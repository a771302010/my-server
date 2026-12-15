(() => {
  'use strict';

  const SANAD_RADIO_DATA = {
    protocol: {
      name: 'SRCP',
      version: '1.1',
      segmentSpanSec: 180,
      autoAdvance: true,
      retryDelayMs: 350,
      strictChannelIsolation: true
    },

    sanadProgramQueue: [
      { step: 1, title: 'راديو سند -- البث المتواصل (المقطع 01)', url: '/radio/track-01.mp3' },
      { step: 2, title: 'راديو سند -- البث المتواصل (المقطع 02)', url: '/radio/track-02.mp3' },
      { step: 3, title: 'راديو سند -- البث المتواصل (المقطع 03)', url: '/radio/track-03.mp3' },
      { step: 4, title: 'راديو سند -- البث المتواصل (المقطع 04)', url: '/radio/track-04.mp3' }
    ],

    channels: [
      {
        id: 'sanad-main-wave',
        category: 'sanad',
        name: 'راديو سند -- البث المتواصل',
        sub: 'بث إذاعي متواصل خاص براديو سند عبر المنظومة',
        country: 'الدولي / اليمن',
        frequency: 'بث رقمي / قمر صناعي معتمد',
        partnerName: 'راديو سند -- البث المركزي',
        enabled: true,
        mode: 'sanad-loop-sequence',
        urls: [
          '/radio/track-01.mp3',
          '/radio/track-02.mp3',
          '/radio/track-03.mp3',
          '/radio/track-04.mp3'
        ]
      },
      {
        id: 'sanad-quran-makkah',
        category: 'quran',
        name: 'إذاعة القرآن الكريم -- السعودية (مكة المكرمة)',
        sub: 'موجات FM/MW حسب المنطقة • بث فضائي نايل سات / عربسات',
        country: 'السعودية',
        frequency: 'حسب المدينة والمنطقة (FM / MW) • فضائي نايل سات / عربسات',
        partnerName: 'إذاعة القرآن الكريم -- السعودية',
        enabled: true,
        mode: 'live-stream',
        urls: [
          '/radio/track-01.mp3',
          '/radio/track-02.mp3'
        ]
      },
      {
        id: 'sanad-quran-cairo',
        category: 'quran',
        name: 'إذاعة القرآن الكريم -- القاهرة',
        sub: 'القاهرة الكبرى 98.2 FM • بث فضائي معتمد',
        country: 'مصر',
        frequency: '98.2 FM • بث فضائي معتمد',
        partnerName: 'إذاعة القرآن الكريم -- مصر',
        enabled: true,
        mode: 'live-stream',
        urls: [
          '/radio/track-02.mp3',
          '/radio/track-03.mp3'
        ]
      },
      {
        id: 'songs-arabic-english-station',
        category: 'music',
        name: 'موجة الأغاني العربية والإنجليزية',
        sub: 'بث متواصل للأغاني والمنوعات عبر النظام',
        country: 'بث رقمي / دولي',
        frequency: 'بث متواصل عبر المنظومة',
        partnerName: 'موجة الأغاني العربية والإنجليزية',
        enabled: true,
        mode: 'live-stream',
        urls: [
          '/radio/track-03.mp3',
          '/radio/track-04.mp3'
        ]
      }
    ],

    contractedFrequencies: [
      {
        partnerName: 'إذاعة القرآن الكريم -- السعودية',
        channelLabel: 'مكة المكرمة / المنطقة الغربية',
        country: 'السعودية',
        frequency: 'حسب المدينة والمنطقة (FM / MW) • فضائي نايل سات / عربسات'
      },
      {
        partnerName: 'إذاعة القرآن الكريم -- مصر',
        channelLabel: 'القاهرة الكبرى',
        country: 'مصر',
        frequency: '98.2 FM • بث فضائي معتمد'
      },
      {
        partnerName: 'موجة الأغاني العربية والإنجليزية',
        channelLabel: 'بث منوعات عربي / إنجليزي',
        country: 'بث رقمي / دولي',
        frequency: 'بث متواصل عبر المنظومة'
      },
      {
        partnerName: 'راديو سند -- البث المركزي',
        channelLabel: 'البث المتواصل',
        country: 'الدولي / اليمن',
        frequency: 'بث رقمي / قمر صناعي معتمد'
      }
    ],

    resolveChannelStream(channelId, streamIndex = 0) {
      const targetId = String(channelId || '').trim();
      const list = this.channels.filter((ch) => ch && ch.enabled !== false);
      if (!list.length) return null;
      const ch = (targetId && list.find((item) => item.id === targetId)) || list[0];
      const urls = Array.isArray(ch.urls)
        ? ch.urls.filter((u) => typeof u === 'string' && u.trim())
        : [];
      if (!urls.length) return null;
      const rawIdx = Number(streamIndex);
      const safeIdx = Number.isFinite(rawIdx) ? Math.trunc(rawIdx) : 0;
      const idx = ((safeIdx % urls.length) + urls.length) % urls.length;
      return {
        channel: ch,
        index: idx,
        url: urls[idx]
      };
    }
  };

  Object.freeze(SANAD_RADIO_DATA.protocol);
  SANAD_RADIO_DATA.sanadProgramQueue.forEach((item) => Object.freeze(item));
  SANAD_RADIO_DATA.channels.forEach((ch) => {
    if (Array.isArray(ch.urls)) Object.freeze(ch.urls);
    Object.freeze(ch);
  });
  SANAD_RADIO_DATA.contractedFrequencies.forEach((freq) => Object.freeze(freq));
  Object.freeze(SANAD_RADIO_DATA.sanadProgramQueue);
  Object.freeze(SANAD_RADIO_DATA.channels);
  Object.freeze(SANAD_RADIO_DATA.contractedFrequencies);
  Object.freeze(SANAD_RADIO_DATA);

  const SANAD_RADIO_CHANNELS = SANAD_RADIO_DATA.channels.map((ch) =>
    Object.assign({}, ch, {
      urls: Array.isArray(ch.urls) ? ch.urls.slice() : []
    })
  );

  function selectChannelAndPlay(channelId, streamIndex = 0) {
    const resolved = SANAD_RADIO_DATA.resolveChannelStream(channelId, streamIndex);
    if (!resolved) return null;

    const nextQueue = Array.isArray(resolved.channel.urls)
      ? resolved.channel.urls.map((url, idx) => ({
          step: idx + 1,
          title: `${resolved.channel.name} (${idx + 1})`,
          url
        }))
      : [];

    window.SANAD_RADIO_RUNTIME = window.SANAD_RADIO_RUNTIME || {};
    window.SANAD_RADIO_RUNTIME.activeChannelId = resolved.channel.id;
    window.SANAD_RADIO_RUNTIME.sanadProgramQueue = nextQueue;

    if (window.SANAD_RADIO_DATA && typeof window.SANAD_RADIO_DATA === 'object') {
      try {
        window.SANAD_RADIO_DATA.sanadProgramQueue = nextQueue;
      } catch (_) {}
    }

    if (window.SanadRadioClient && typeof window.SanadRadioClient.playChannel === 'function') {
      window.SanadRadioClient.playChannel(resolved.channel.id, resolved.index, resolved.url);
    }

    try {
      window.dispatchEvent(
        new CustomEvent('sanad:radio-updated', {
          detail: {
            channelId: resolved.channel.id,
            index: resolved.index,
            url: resolved.url,
            queue: nextQueue
          }
        })
      );
    } catch (_) {}

    return resolved;
  }

  window.SANAD_RADIO_DATA = SANAD_RADIO_DATA;
  window.SANAD_RADIO_CHANNELS = SANAD_RADIO_CHANNELS;
  window.SanadRadioChannelsAPI = {
    getAll: () => SANAD_RADIO_CHANNELS.slice(),
    getById: (id) => SANAD_RADIO_CHANNELS.find((c) => c.id === String(id || '').trim()) || null,
    resolve: (id, idx = 0) => SANAD_RADIO_DATA.resolveChannelStream(id, idx),
    selectAndPlay: selectChannelAndPlay
  };
})();
