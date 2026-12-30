// 見張り役とのやり取り。1分ごとに聞き、値段の全体は見張り役が新しく読んだ時だけ取りに行く。
// 相場チェッカーは読まない。試し版ではページの中で、アプリでは裏側で動く
export const EVERY = 60;
export class Feed {
  // call(method, path, body) → [状態, 中身]。つながらなければ例外か [0]
  constructor({ call, onChange = () => {}, onEvents = () => {}, after = null }) {
    Object.assign(this, { call, onChange, onEvents, after });
    this.s = { link: "wait", watches: [], events: [], log: [], status: {}, prices: null, device: true, now: 0 };
    this.line = Promise.resolve();
  }
  queue(job) { const r = this.line.then(job); this.line = r.catch(() => {}); return r; }
  set(x) { this.s = { ...this.s, ...x }; this.onChange(this.s); }
  async ask(m, p, b) {
    let r; try { r = await this.call(m, p, b); } catch { r = [0, null]; }
    if (r[0] === 200) return r[1];
    this.set({ link: r[0] === 401 || r[0] === 403 ? "key" : "down" });
    return null;
  }
  take(d) {
    const { watches, log, status, device, now, any } = d;
    return { link: "ok", watches, log, status, device, now, any: Boolean(any) };      // any は、見張り役が「どこかの駅」を見張れるか
  }
  poll() {
    return this.queue(async () => {
      const seen = this.s.events.at(-1)?.n ?? 0, d = await this.ask("GET", `/pc?after=${seen}`);
      if (!d) return false;
      const reset = d.seq < seen, events = [...(reset ? [] : this.s.events), ...d.events].slice(-100);
      const x = { ...this.take(d), events, since: d.since };
      if (d.status.read && d.status.read !== this.s.priceAt) {
        const p = await this.ask("GET", "/prices");
        if (p) { x.prices = p.prices; x.priceAt = d.status.read; }
      }
      // 前に知らせた番号より後のものだけを知らせる。初めて動かした時は、過去の分を知らせない
      const last = this.after, fresh = last === null ? [] : events.filter((e) => e.n > last);
      this.after = reset ? d.seq : Math.max(last ?? 0, d.seq);
      this.set(x);
      if (fresh.length || last === null || reset) this.onEvents(fresh, this.after);
      return true;
    });
  }
  // 書き換えたら、返ってきた姿をそのまま映し、知らせも見に行く
  async change(m, p, b) { const d = await this.queue(() => this.ask(m, p, b)); if (!d) return false; this.set(this.take(d)); await this.poll(); return true; }
  saveWatch(w) { return this.change("PUT", "/watch", w); }
  dropWatch(id) { return this.change("POST", "/watch/delete", { id }); }
  start() { this.poll(); this.timer = setInterval(() => this.poll(), EVERY * 1000); }
  stop() { clearInterval(this.timer); }
}
