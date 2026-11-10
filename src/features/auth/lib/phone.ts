// "98765 43210", "098765…", "+91 98765…" → "+919876543210". Other countries:
// type the full number with "+". Null when it can't be a real number.
export function toE164(raw: string): string | null {
    const trimmed = raw.trim();
    if (trimmed.startsWith('+')) {
        const n = `+${trimmed.replace(/\D/g, '')}`;
        return /^\+[1-9]\d{7,14}$/.test(n) ? n : null;
    }
    let d = trimmed.replace(/\D/g, '');
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : null;
}
