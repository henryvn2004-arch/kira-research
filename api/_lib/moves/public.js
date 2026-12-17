// Company moves (D4/D7) are off the public site since 2026-12-17 (owner): a feed of named companies reads as
// company data to a payment reviewer. Set COMPANY_MOVES_PUBLIC=1 in Vercel to bring the pages and API back.
export const movesOn = () => process.env.COMPANY_MOVES_PUBLIC === '1';
