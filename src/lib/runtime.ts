/**
 * Ishga tushish muhiti: serverless (Vercel, Netlify) — doimiy jarayon, disk va ichki taymer yo‘q;
 * VPS / Docker — oddiy doimiy server. SERVERLESS=1 bilan qo‘lda ham belgilash mumkin.
 */
export const isVercel = () => process.env.VERCEL === "1";
export const isNetlify = () => process.env.NETLIFY === "true" || Boolean(process.env.NETLIFY_BLOBS_CONTEXT) || process.env.FILE_STORAGE === "netlify";
export const isServerless = () => isVercel() || isNetlify() || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME) || process.env.SERVERLESS === "1";
