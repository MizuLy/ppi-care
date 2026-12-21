const { prisma } = require("../../libs/prisma");

// Standard Gemini 2.5 Flash online prediction rates, in USD per million tokens.
const INPUT_USD_PER_MILLION = 0.30;
const OUTPUT_USD_PER_MILLION = 2.50;

const safeInt = (value) => (Number.isFinite(Number(value)) && Number(value) >= 0 ? Math.round(Number(value)) : 0);

const recordUsage = async ({ requestId, stage, model, response, groundedSearch = false }) => {
  const usage = response?.usageMetadata || {};
  const inputTokens = safeInt(usage.promptTokenCount);
  const outputTokens = safeInt(usage.candidatesTokenCount);
  const totalTokens = safeInt(usage.totalTokenCount) || inputTokens + outputTokens;
  const estimatedUsd =
    (inputTokens / 1_000_000) * INPUT_USD_PER_MILLION +
    (outputTokens / 1_000_000) * OUTPUT_USD_PER_MILLION;

  try {
    await prisma.aiUsage.create({
      data: {
        requestId,
        stage,
        model,
        inputTokens,
        outputTokens,
        totalTokens,
        estimatedUsd,
        groundedSearch,
      },
    });
  } catch (error) {
    // Usage tracking must never turn a successful AI response into an API failure.
    console.error("AI usage tracking failed:", error.message);
  }

  return { inputTokens, outputTokens, totalTokens, estimatedUsd };
};

const todayStart = () => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
};

const summary = async () => {
  const from = todayStart();
  const where = { createdAt: { gte: from } };
  const [aggregate, requests] = await Promise.all([
    prisma.aiUsage.aggregate({
      where,
      _count: { _all: true },
      _sum: { inputTokens: true, outputTokens: true, totalTokens: true, estimatedUsd: true },
    }),
    prisma.aiUsage.findMany({ where, distinct: ["requestId"], select: { requestId: true } }),
  ]);

  return {
    date: from.toISOString().slice(0, 10),
    requests: requests.length,
    calls: aggregate._count._all,
    inputTokens: aggregate._sum.inputTokens || 0,
    outputTokens: aggregate._sum.outputTokens || 0,
    totalTokens: aggregate._sum.totalTokens || 0,
    estimatedUsd: Number((aggregate._sum.estimatedUsd || 0).toFixed(6)),
  };
};

module.exports = { recordUsage, summary };
