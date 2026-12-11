// rec-mp4.js — turn recorded MPEG-TS fragments into a normal MP4.
//
// Why: phone galleries (MIUI, Samsung, Google Photos) don't play .ts
// files and handle browser WebM badly (no duration, no seeking). This
// remuxes the stream's own H.264 + AAC into a standard MP4 with a full
// index (moov at the front), with no re-encoding: same quality as the
// broadcast, plays and seeks in every gallery.
//
// Exposes window.recTsToMp4(parts) -> Uint8Array | null.
// `parts` is an array of ArrayBuffer / typed arrays / Blobs already
// read to ArrayBuffer, in play order. Returns null for anything it
// can't handle safely (HEVC, MP3/AC-3 audio, encrypted, malformed),
// so the caller can fall back to saving the original .ts.
// Needs mp4-muxer (window.Mp4Muxer, MIT, vendored as mp4-muxer.js).
(function () {
  'use strict';

  function concat(parts) {
    let total = 0;
    const arrs = parts.map((p) => {
      const a = p instanceof Uint8Array ? p : new Uint8Array(p.buffer ? p.buffer : p, p.byteOffset || 0, p.byteLength);
      total += a.length;
      return a;
    });
    const out = new Uint8Array(total);
    let o = 0;
    for (const a of arrs) { out.set(a, o); o += a.length; }
    return out;
  }

  function readTimestamp(b, i) {
    // 33-bit PES timestamp spread over 5 bytes
    return ((b[i] & 0x0e) * 536870912) + // << 29
      ((b[i + 1] << 22) | ((b[i + 2] & 0xfe) << 14) | (b[i + 3] << 7) | ((b[i + 4] & 0xfe) >> 1));
  }

  // ---- MPEG-TS demux -> PES packets per stream -------------------------
  function demux(data) {
    let pmtPid = -1, videoPid = -1, audioPid = -1, videoType = 0, audioType = 0;
    const pes = { v: [], a: [] };
    const cur = { v: null, a: null };
    function flush(k) {
      const c = cur[k];
      cur[k] = null;
      if (!c || !c.chunks.length) return;
      const body = concat(c.chunks);
      if (body.length < 9 || body[0] !== 0 || body[1] !== 0 || body[2] !== 1) return;
      const flags = body[7];
      const hdrLen = body[8];
      let pts = null, dts = null;
      if (flags & 0x80) { pts = readTimestamp(body, 9); dts = pts; }
      if ((flags & 0xc0) === 0xc0) dts = readTimestamp(body, 14);
      const payload = body.subarray(9 + hdrLen);
      pes[k].push({ pts, dts, data: payload });
    }
    // find first sync byte
    let start = 0;
    while (start < data.length - 188 && !(data[start] === 0x47 && data[start + 188] === 0x47)) start++;
    for (let p = start; p + 188 <= data.length; p += 188) {
      if (data[p] !== 0x47) {
        // resync (fragments are concatenated; they normally stay aligned)
        let q = p + 1;
        while (q + 188 <= data.length && !(data[q] === 0x47 && (q + 188 === data.length || data[q + 188] === 0x47))) q++;
        p = q - 188;
        continue;
      }
      const pusi = (data[p + 1] & 0x40) !== 0;
      const pid = ((data[p + 1] & 0x1f) << 8) | data[p + 2];
      const afc = (data[p + 3] >> 4) & 3;
      if ((data[p + 3] & 0xc0) !== 0) return { error: 'scrambled' };
      let off = p + 4;
      if (afc === 2) continue;
      if (afc === 3) off += 1 + data[p + 4];
      if (off >= p + 188) continue;
      if (pid === 0) {
        if (pusi) off += 1 + data[off];
        const secLen = ((data[off + 1] & 0x0f) << 8) | data[off + 2];
        const end = Math.min(off + 3 + secLen - 4, p + 188);
        for (let i = off + 8; i + 4 <= end; i += 4) {
          const prog = (data[i] << 8) | data[i + 1];
          if (prog !== 0) { pmtPid = ((data[i + 2] & 0x1f) << 8) | data[i + 3]; break; }
        }
        continue;
      }
      if (pid === pmtPid) {
        if (pusi) off += 1 + data[off];
        const secLen = ((data[off + 1] & 0x0f) << 8) | data[off + 2];
        const end = Math.min(off + 3 + secLen - 4, p + 188);
        const progInfoLen = ((data[off + 10] & 0x0f) << 8) | data[off + 11];
        for (let i = off + 12 + progInfoLen; i + 5 <= end;) {
          const type = data[i];
          const epid = ((data[i + 1] & 0x1f) << 8) | data[i + 2];
          const esLen = ((data[i + 3] & 0x0f) << 8) | data[i + 4];
          if (videoPid < 0 && (type === 0x1b || type === 0x24 || type === 0x02)) { videoPid = epid; videoType = type; }
          if (audioPid < 0 && (type === 0x0f || type === 0x11 || type === 0x03 || type === 0x04 || type === 0x81)) { audioPid = epid; audioType = type; }
          i += 5 + esLen;
        }
        continue;
      }
      const k = pid === videoPid ? 'v' : pid === audioPid ? 'a' : null;
      if (!k) continue;
      if (pusi) { flush(k); cur[k] = { chunks: [] }; }
      if (cur[k]) cur[k].chunks.push(data.subarray(off, p + 188));
    }
    flush('v'); flush('a');
    return { pes, videoType, audioType, hasVideo: videoPid >= 0, hasAudio: audioPid >= 0 };
  }

  // ---- H.264 ---------------------------------------------------------
  function splitNals(b) {
    const nals = [];
    let i = 0, start = -1;
    while (i + 3 <= b.length) {
      if (b[i] === 0 && b[i + 1] === 0 && (b[i + 2] === 1 || (b[i + 2] === 0 && i + 3 < b.length && b[i + 3] === 1))) {
        const sc = b[i + 2] === 1 ? 3 : 4;
        if (start >= 0) {
          let end = i;
          while (end > start && b[end - 1] === 0) end--;
          if (end > start) nals.push(b.subarray(start, end));
        }
        i += sc;
        start = i;
      } else i++;
    }
    if (start >= 0 && start < b.length) nals.push(b.subarray(start));
    return nals;
  }
  function stripEmulation(n) {
    const out = [];
    for (let i = 0; i < n.length; i++) {
      if (i >= 2 && n[i] === 3 && n[i - 1] === 0 && n[i - 2] === 0) continue;
      out.push(n[i]);
    }
    return new Uint8Array(out);
  }
  function spsSize(sps) {
    // minimal SPS parser for width/height
    const d = stripEmulation(sps);
    let bit = 8; // skip NAL header
    const u = (n) => { let v = 0; for (let k = 0; k < n; k++) { v = (v << 1) | ((d[bit >> 3] >> (7 - (bit & 7))) & 1); bit++; } return v; };
    const ue = () => { let z = 0; while (u(1) === 0 && z < 32) z++; return (2 ** z) - 1 + (z ? u(z) : 0); };
    const se = () => { const v = ue(); return (v & 1) ? (v + 1) / 2 : -(v / 2); };
    const profile = u(8); u(8); u(8); ue();
    let chroma = 1;
    if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].indexOf(profile) >= 0) {
      chroma = ue(); if (chroma === 3) u(1);
      ue(); ue(); u(1);
      if (u(1)) {
        for (let i = 0; i < (chroma !== 3 ? 8 : 12); i++) {
          if (u(1)) { let last = 8, next = 8; const size = i < 6 ? 16 : 64; for (let j = 0; j < size; j++) { if (next !== 0) next = (last + se() + 256) % 256; last = next === 0 ? last : next; } }
        }
      }
    }
    ue();
    const pocType = ue();
    if (pocType === 0) ue();
    else if (pocType === 1) { u(1); se(); se(); const n = ue(); for (let i = 0; i < n; i++) se(); }
    ue(); u(1);
    const wMbs = ue() + 1, hMapUnits = ue() + 1;
    const frameMbsOnly = u(1);
    if (!frameMbsOnly) u(1);
    u(1);
    let cl = 0, cr = 0, ct = 0, cb = 0;
    if (u(1)) { cl = ue(); cr = ue(); ct = ue(); cb = ue(); }
    const cropX = chroma === 0 ? 1 : 2, cropY = (chroma === 1 ? 2 : 1) * (2 - frameMbsOnly);
    return {
      width: wMbs * 16 - (cl + cr) * cropX,
      height: (2 - frameMbsOnly) * hMapUnits * 16 - (ct + cb) * cropY,
      codec: 'avc1.' + [sps[1], sps[2], sps[3]].map((x) => x.toString(16).padStart(2, '0')).join(''),
    };
  }
  function avcC(sps, pps) {
    const out = new Uint8Array(11 + sps.length + pps.length);
    out.set([1, sps[1], sps[2], sps[3], 0xff, 0xe1, sps.length >> 8, sps.length & 0xff], 0);
    out.set(sps, 8);
    let o = 8 + sps.length;
    out.set([1, pps.length >> 8, pps.length & 0xff], o); o += 3;
    out.set(pps, o);
    return out;
  }

  // ---- AAC (ADTS) ----------------------------------------------------
  const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

  function unwrap(ts, ref) {
    // undo 33-bit wraparound relative to ref
    if (ts === null) return null;
    const W = 8589934592;
    while (ts - ref > W / 2) ts -= W;
    while (ref - ts > W / 2) ts += W;
    return ts;
  }

  function recTsToMp4(parts) {
    try {
      if (!window.Mp4Muxer) return null;
      const data = concat(parts);
      const dm = demux(data);
      if (dm.error || !dm.hasVideo || dm.videoType !== 0x1b) return null; // H.264 only
      if (dm.hasAudio && dm.audioType !== 0x0f) return null; // ADTS AAC only

      // Video access units
      let sps = null, pps = null, info = null, ref = null;
      const vs = [];
      for (const p of dm.pes.v) {
        if (p.pts === null) continue;
        if (ref === null) ref = p.dts;
        const dts = unwrap(p.dts, ref), pts = unwrap(p.pts, ref);
        ref = dts;
        const nals = splitNals(p.data);
        let key = false, size = 0;
        const keep = [];
        for (const n of nals) {
          const t = n[0] & 0x1f;
          if (t === 9) continue; // access unit delimiter
          if (t === 7) { if (!sps) { sps = n; try { info = spsSize(n); } catch (e) { info = null; } } }
          if (t === 8 && !pps) pps = n;
          if (t === 5) key = true;
          keep.push(n); size += 4 + n.length;
        }
        if (!keep.length) continue;
        const s = new Uint8Array(size);
        let o = 0;
        for (const n of keep) { s[o] = n.length >>> 24; s[o + 1] = (n.length >> 16) & 0xff; s[o + 2] = (n.length >> 8) & 0xff; s[o + 3] = n.length & 0xff; s.set(n, o + 4); o += 4 + n.length; }
        vs.push({ dts, pts, key, data: s });
      }
      if (!sps || !pps || !info || !info.width || !info.height) return null;
      const firstKey = vs.findIndex((x) => x.key);
      if (firstKey < 0) return null;
      const video = vs.slice(firstKey);
      video.sort((a, b) => a.dts - b.dts);
      const base = video[0].dts;

      // Audio frames
      const audio = [];
      let aRate = 0, aCh = 0, aObj = 0, aRef = base, pending = null;
      for (const p of dm.pes.a) {
        let buf = p.data;
        if (pending) { const m = new Uint8Array(pending.length + buf.length); m.set(pending); m.set(buf, pending.length); buf = m; pending = null; }
        if (p.pts === null) continue;
        let t = unwrap(p.pts, aRef);
        aRef = t;
        let i = 0;
        while (i + 7 <= buf.length) {
          if (buf[i] !== 0xff || (buf[i + 1] & 0xf6) !== 0xf0) { i++; continue; }
          const prot = buf[i + 1] & 1;
          const obj = ((buf[i + 2] >> 6) & 3) + 1;
          const fi = (buf[i + 2] >> 2) & 0x0f;
          const ch = ((buf[i + 2] & 1) << 2) | (buf[i + 3] >> 6);
          const len = ((buf[i + 3] & 3) << 11) | (buf[i + 4] << 3) | (buf[i + 5] >> 5);
          const hl = prot ? 7 : 9;
          if (len < hl || fi >= AAC_RATES.length) { i++; continue; }
          if (i + len > buf.length) { pending = buf.subarray(i); break; }
          if (!aRate) { aRate = AAC_RATES[fi]; aCh = ch || 2; aObj = obj; }
          audio.push({ pts: t, data: buf.slice(i + hl, i + len) });
          t += 1024 * 90000 / (aRate || AAC_RATES[fi]);
          i += len;
        }
      }
      const useAudio = audio.length > 0 && aRate > 0;
      const aFrames = useAudio ? audio.filter((a) => a.pts >= base) : [];

      const target = new window.Mp4Muxer.ArrayBufferTarget();
      const opts = {
        target,
        video: { codec: 'avc', width: info.width, height: info.height },
        fastStart: 'in-memory',
        firstTimestampBehavior: 'offset',
      };
      if (useAudio && aFrames.length) opts.audio = { codec: 'aac', numberOfChannels: aCh, sampleRate: aRate };
      const muxer = new window.Mp4Muxer.Muxer(opts);
      const us = (t) => Math.max(0, Math.round((t - base) * 1e6 / 90000));
      const vMeta = { decoderConfig: { codec: info.codec, codedWidth: info.width, codedHeight: info.height, description: avcC(sps, pps) } };
      // Merge-add in time order so the muxer interleaves tracks.
      let ai = 0;
      const asc = new Uint8Array([(aObj << 3) | (AAC_RATES.indexOf(aRate) >> 1), ((AAC_RATES.indexOf(aRate) & 1) << 7) | (aCh << 3)]);
      const aMeta = { decoderConfig: { codec: 'mp4a.40.' + aObj, numberOfChannels: aCh, sampleRate: aRate, description: asc } };
      const aDur = Math.round(1024 * 1e6 / (aRate || 48000));
      let lastV = -1;
      for (let i = 0; i < video.length; i++) {
        const v = video[i];
        while (opts.audio && ai < aFrames.length && aFrames[ai].pts <= v.dts) {
          muxer.addAudioChunkRaw(aFrames[ai].data, 'key', us(aFrames[ai].pts), aDur, ai === 0 ? aMeta : undefined);
          ai++;
        }
        const dtsUs = us(v.dts);
        if (dtsUs <= lastV) continue; // duplicate / out of order: skip
        const next = video[i + 1];
        const durUs = next ? Math.max(1, us(next.dts) - dtsUs) : (i > 0 ? Math.max(1, dtsUs - us(video[i - 1].dts)) : 40000);
        const cto = Math.max(0, us(v.pts) - dtsUs);
        muxer.addVideoChunkRaw(v.data, v.key ? 'key' : 'delta', dtsUs + cto, durUs, lastV < 0 ? vMeta : undefined, cto);
        lastV = dtsUs;
      }
      while (opts.audio && ai < aFrames.length) {
        muxer.addAudioChunkRaw(aFrames[ai].data, 'key', us(aFrames[ai].pts), aDur, ai === 0 ? aMeta : undefined);
        ai++;
      }
      muxer.finalize();
      return new Uint8Array(target.buffer);
    } catch (e) {
      try { console.warn('recTsToMp4 failed', e); } catch (e2) { /* no console */ }
      return null;
    }
  }
  window.recTsToMp4 = recTsToMp4;
})();
