// Một booking cho cả cơ sở chỉ nhập MỘT tổng giá; bên dưới mỗi căn là một dòng booking nên phải chia ra.
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);

/** Chia `total` cho các căn theo giá Net (mỗi căn không thấp hơn Net khi tổng đủ); thiếu Net thì chia đều. Căn cuối nhận phần dư. */
export function splitTotal(total: number, nets: (number | null)[]): number[] {
  const known = nets.every((n) => n !== null) && sum(nets as number[]) > 0;
  const w = known ? (nets as number[]) : nets.map(() => 1);
  const all = sum(w);
  const base = known && total >= all ? w : w.map(() => 0);
  const rest = total - sum(base);
  const out = w.map((x, i) => base[i] + Math.floor((rest * x) / all));
  out[out.length - 1] += total - sum(out);
  return out;
}

/** Chia giá từng đêm theo tổng của từng căn: cộng theo căn ra đúng tổng căn, cộng theo đêm ra đúng giá đêm. null nếu không chia khớp được. */
export function splitNightly(nightly: number[], totals: number[]): number[][] | null {
  const all = sum(totals);
  if (!nightly.length || sum(nightly) !== all || all <= 0) return null;
  const last = nightly.length - 1;
  const out = totals.slice(0, -1).map((t) => {
    const row = nightly.map((n) => Math.floor((n * t) / all));
    row[last] = t - sum(row.slice(0, last));
    return row;
  });
  out.push(nightly.map((n, d) => n - sum(out.map((r) => r[d]))));
  return out.some((r) => r.some((x) => x < 0)) ? null : out;
}

/** Phân bổ `amount` theo mức còn có thể nhận của từng căn (`caps`): không vượt mức khi đủ chỗ; vượt tổng mức thì phần dư vào căn lớn nhất. */
export function allocate(amount: number, caps: number[]): number[] {
  const w = caps.map((c) => Math.max(c, 0));
  const all = sum(w);
  const biggest = w.indexOf(Math.max(...w));
  if (all === 0) return w.map((_, i) => (i === 0 ? amount : 0));
  const within = Math.min(amount, all);
  const out = w.map((c) => Math.floor((within * c) / all));
  let left = within - sum(out);
  for (let i = 0; left > 0; i = (i + 1) % out.length) if (out[i] < w[i]) { out[i]++; left--; }
  out[biggest] += amount - within;
  return out;
}
