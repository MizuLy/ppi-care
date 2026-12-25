import { useState } from "react";
import { LuTriangleAlert, LuWrench } from "react-icons/lu";
import { chatRepair, quickCheck } from "../../api/autodoctor";
import VehicleChat from "./VehicleChat";
import RepairResult from "./RepairResult";
import { card } from "./styles";

export default function RepairCheckTab({ pos }) {
  const [car, setCar] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [resultId, setResultId] = useState(0);
  const [messages, setMessages] = useState([]);

  const run = async (fetchResult) => {
    setBusy(true);
    setError("");
    try {
      const next = await fetchResult();
      if (next.diagnosis) setResult(next);
      setMessages((items) => [
        ...items.filter((item) => !item.pending),
        { role: "assistant", text: next.reply || next.diagnosis?.answer || next.diagnosis?.issue || "I’m ready to help with your vehicle." },
      ]);
      setResultId((n) => n + 1);
    } catch (e) {
      setResult(null);
      setMessages((items) => items.filter((item) => !item.pending));
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const describe = (text, photos) => {
    const carName = car && `${car.brand} ${car.model}`;
    const userText = text || `Sent ${photos.length} vehicle photo${photos.length === 1 ? "" : "s"}`;
    const progress = [
      text && "Reading your description…",
      photos.length > 0 && `Inspecting your ${photos.length === 1 ? "photo" : "photos"}…`,
      "Checking repair details and researching current prices…",
    ].filter(Boolean);
    setMessages((items) => [
      ...items,
      { role: "user", text: userText, images: photos.map((photo) => URL.createObjectURL(photo)) },
      ...progress.map((status) => ({ role: "assistant", text: status, pending: true })),
    ]);
    run(() => chatRepair({
      message: text,
      photos,
      history: messages,
      pos,
      car: carName,
      onProgress: (phase) => setMessages((items) => [
        ...items.filter((item) => !item.pending),
        { role: "assistant", text: phase, pending: true },
      ]),
    }));
  };

  const pick = (selectedCar, repair) => {
    setMessages((items) => [
      ...items,
      { role: "user", text: `${selectedCar.brand} ${selectedCar.model} · ${repair.repair}` },
      { role: "assistant", text: "Checking the repair benchmark…", pending: true },
    ]);
    run(() => quickCheck(selectedCar.model, repair.slug, pos));
  };

  return (
    <>
      <section className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden md:gap-3 md:max-h-full md:overflow-y-auto md:rounded-[28px] md:bg-white md:p-5 [&>*]:shrink-0">
        <div className="flex items-center gap-3 rounded-3xl bg-white px-4 py-3 md:hidden">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--tint)]"><LuWrench size={20} aria-hidden="true" /></span>
          <div><p className="font-display font-bold">AutoDoctor</p><p className="text-xs text-muted">Send a photo or ask about the damage</p></div>
        </div>
        <VehicleChat busy={busy} car={car} messages={messages} result={result} pos={pos} onCar={setCar} onPick={pick} onSend={describe} onError={setError} />
        {error && <p className="flex items-start gap-2 text-sm text-ink"><LuTriangleAlert className="mt-0.5 shrink-0" aria-hidden="true" /> {error}</p>}
      </section>

      <section className="hidden min-h-0 flex-1 flex-col gap-3 overflow-y-auto md:flex">
        {result ? <RepairResult key={resultId} result={result} pos={pos} /> : <div className={`${card} flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center`}><span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[var(--tint)]"><LuWrench size={28} aria-hidden="true" /></span><p className="max-w-52 font-display text-lg font-bold leading-snug">Your fair price and the nearest garages will show here.</p></div>}
      </section>
    </>
  );
}
