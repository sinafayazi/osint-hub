import "server-only";
import { tx, type Fact, type Item } from "../types";
import { getJson, type Source } from "../run";
import { cryptoChain } from "../detect";

const USDT_TRON = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const date = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** integer smallest-unit string → decimal string without float rounding */
export function units(raw: string | number | bigint, decimals: number) {
  const s = BigInt(raw).toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, -decimals) || "0", frac = s.slice(-decimals).replace(/0+$/, "");
  return frac ? `${whole}.${frac.slice(0, 6)}` : whole;
}

async function btc(a: string) {
  const d = await getJson<{ chain_stats: { funded_txo_sum: number; spent_txo_sum: number; tx_count: number } }>(`https://mempool.space/api/address/${a}`);
  const txs = await getJson<{ txid: string; status: { block_time?: number } }[]>(`https://mempool.space/api/address/${a}/txs`).catch(() => []);
  const s = d.chain_stats;
  return {
    facts: [
      { label: tx("Balance", "موجودی"), value: `${units(s.funded_txo_sum - s.spent_txo_sum, 8)} BTC` },
      { label: tx("Total received", "مجموع دریافتی"), value: `${units(s.funded_txo_sum, 8)} BTC` },
      { label: tx("Transactions", "تراکنش‌ها"), value: String(s.tx_count) },
      ...(txs[0]?.status.block_time ? [{ label: tx("Last activity", "آخرین فعالیت"), value: date(txs[0].status.block_time * 1000) }] : []),
    ] as Fact[],
    items: txs.slice(0, 15).map((t) => ({ title: `${t.txid.slice(0, 12)}…`, sub: t.status.block_time ? date(t.status.block_time * 1000) : "pending", url: `https://mempool.space/tx/${t.txid}` })) as Item[],
    active: s.tx_count > 0, raw: { stats: d, txs },
  };
}

async function eth(a: string) {
  const rpc = (method: string, params: unknown[]) => getJson<{ result: string }>("https://ethereum-rpc.publicnode.com",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.result);
  const [bal, nonce, code] = await Promise.all([rpc("eth_getBalance", [a, "latest"]), rpc("eth_getTransactionCount", [a, "latest"]), rpc("eth_getCode", [a, "latest"])]);
  let items: Item[] = [];
  const key = process.env.ETHERSCAN_API_KEY;
  if (key) {
    const h = await getJson<{ result: { hash: string; from: string; to: string; value: string; timeStamp: string }[] | string }>(
      `https://api.etherscan.io/v2/api?chainid=1&module=account&action=txlist&address=${a}&sort=desc&page=1&offset=20&apikey=${key}`).catch(() => null);
    if (h && Array.isArray(h.result)) items = h.result.map((t) => {
      const other = t.from.toLowerCase() === a.toLowerCase() ? t.to : t.from;
      return { title: other, sub: `${date(+t.timeStamp * 1000)} · ${units(t.value, 18)} ETH`, pivot: "crypto" as const };
    });
  }
  return {
    facts: [
      { label: tx("Balance", "موجودی"), value: `${units(bal, 18)} ETH` },
      { label: tx("Sent transactions", "تراکنش‌های ارسالی"), value: String(parseInt(nonce, 16)) },
      { label: tx("Account type", "نوع حساب"), value: code && code !== "0x" ? tx("smart contract", "قرارداد هوشمند") : tx("personal wallet", "کیف پول شخصی") },
    ] as Fact[],
    items, active: BigInt(bal) > 0n || parseInt(nonce, 16) > 0 || (!!code && code !== "0x"), raw: { balance: bal, nonce, isContract: code !== "0x" },
  };
}

async function tron(a: string) {
  const acc = (await getJson<{ data: { balance?: number; create_time?: number; latest_opration_time?: number; trc20?: Record<string, string>[] }[] }>(`https://api.trongrid.io/v1/accounts/${a}`)).data[0];
  if (!acc) return { facts: [] as Fact[], items: [] as Item[], active: false, raw: null };
  const usdt = acc.trc20?.find((t) => t[USDT_TRON])?.[USDT_TRON] ?? "0";
  const tr = await getJson<{ data: { transaction_id: string; from: string; to: string; value: string; block_timestamp: number }[] }>(
    `https://api.trongrid.io/v1/accounts/${a}/transactions/trc20?limit=20&contract_address=${USDT_TRON}`).catch(() => ({ data: [] }));
  return {
    facts: [
      { label: tx("USDT balance", "موجودی تتر"), value: `${units(usdt, 6)} USDT` },
      { label: tx("TRX balance", "موجودی TRX"), value: `${units(acc.balance ?? 0, 6)} TRX` },
      ...(acc.create_time ? [{ label: tx("Created", "ایجاد"), value: date(acc.create_time) }] : []),
      ...(acc.latest_opration_time ? [{ label: tx("Last activity", "آخرین فعالیت"), value: date(acc.latest_opration_time) }] : []),
    ] as Fact[],
    // counterparties are pivots: follow the money one hop
    items: tr.data.map((t) => {
      const out = t.from === a;
      return { title: out ? t.to : t.from, sub: `${out ? "→" : "←"} ${units(t.value, 6)} USDT · ${date(t.block_timestamp)}`, pivot: "crypto" as const };
    }) as Item[],
    active: true, raw: { account: acc, usdtTransfers: tr.data },
  };
}

export const cryptoWallet: Source = { id: "crypto.wallet", async run(q) {
  const a = q.trim();
  const chain = cryptoChain(a);
  if (!chain) throw new Error("unrecognised address");
  const r = await (chain === "btc" ? btc(a) : chain === "eth" ? eth(a) : tron(a));
  const name = { btc: "Bitcoin", eth: "Ethereum", tron: "TRON" }[chain];
  return {
    found: r.active, facts: [{ label: tx("Network", "شبکه"), value: name }, ...r.facts], items: r.items, raw: r.raw,
    headline: !r.active ? tx(`This ${name} address has no activity yet.`, `این آدرس ${name} هنوز هیچ فعالیتی ندارد.`)
      : tx(`This ${name} address is in use.${r.items.some((i) => i.pivot) ? " The listed counterparties are other wallets it traded with — click one to follow the money." : ""}`,
           `آدرس فعال ${name}.${r.items.some((i) => i.pivot) ? " طرف‌های فهرست‌شده کیف‌پول‌هایی‌اند که با آن تراکنش داشته — روی یکی بزنید تا مسیر پول را دنبال کنید." : ""}`),
  };
}};
