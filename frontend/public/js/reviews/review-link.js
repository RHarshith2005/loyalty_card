// The server enforces this same allowlist before saving or redirecting.
const direct=/^https:\/\/(?:g\.page\/(?:r\/)?[A-Za-z0-9_-]+\/review\/?(?:\?rc)?|search\.google\.com\/local\/writereview\?placeid=[A-Za-z0-9_-]+)$/
export const validReviewUrl=url=>typeof url==='string'&&url.length<=400&&direct.test(url)
