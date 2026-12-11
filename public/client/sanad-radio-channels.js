(() => {  'use strict';

  const SANAD_
RADIO_DATA = {
    protocol: {
on: '1.1',
      se      name: 'SRCP',
      vers
igmentSpanSec: 180,
      autoAdvance: true,
      retryDelayMs: 350,
    { step: 1, title: 'راديو سند -      strictChannelIsolation: true
    },

    sanadProgramQueue: [
 
 - البث المتواصل (المقطع 01)', url: '/radio/track-01.mp3' },
      { step: 2, title: 'راديو سند -- البث المتواصل (المقطع 02)', url: '/radio/track-02.mp3' },
4)', url: '/radio/track-04.mp3' },
      { step: 5, title: 'راديو سند -- البث المباشر 24/7', ur      { step: 3, title: 'راديو سند -- البث المتواصل (المقطع 03)', url: '/radio/track-03.mp3' },
      { step: 4, title: 'راديو سند -- البث المتواصل (المقطع 
0l: '/api/radio/stream?ch=sanad-main-wave' }
    ],

    channels: [
      {
        id: 'sanad-main-wave',
        category: 'sanad',
        name: 'راديو سند -- البث المتواصل',
        sub: 'بث إذاعي متواصل خاص براديو سند عبر المنظومة',
        country: 'الدولي / اليمن',
         '/radio/track-04.mp3',
          '/api        frequency: 'بث رقمي / قمر صناعي معتمد',
        partnerName: 'راديو سند -- البث المركزي',
        enabled: true,
        mode: 'sanad-loop-sequence',
        urls: [
          '/radio/track-01.mp3',
          '/radio/track-02.mp3',
          '/radio/track-03.mp3',
 /radio/stream?ch=sanad-main-wave'
        ]
      },
e: 'إذا      {
        id: 'sanad-quran-makkah',
        category: 'quran',
        name: 'إذاعة القرآن الكريم -- السعودية (مكة المكرمة)',
        sub: 'موجات FM/MW حسب المنطقة • بث فضائي نايل سات / عربسات',
        country: 'السعودية',
        frequency: 'حسب المدينة والمنطقة (FM / MW) • فضائي نايل سات / عربسات',
        partnerNa
mعة القرآن الكريم -- السعودية',
        enabled: true,
        mode: 'live-stream',
        urls: [
          '/api/radio/stream?ch=quran-makkah'
        ]
      },
      {
        id: 'sanad-quran-cairo',
        category: 'quran',
        name: 'إذاعة القرآن الكريم -- القاهرة',
        sub: 'القاهرة الكبرى 98.2 FM • بث فضائي معتمد',
    name: 'موجة الأغاني        country: 'مصر',
        frequency: '98.2 FM • بث فضائي معتمد',
        partnerName: 'إذاعة القرآن الكريم -- مصر',
        enabled: true,
        mode: 'live-stream',
        urls: [
          '/api/radio/stream?ch=quran-cairo'
        ]
      },
      {
        id: 'songs-arabic-english-station',
        category: 'music',
   
  العربية والإنجليزية',
        sub: 'بث متواصل للأغاني والمنوعات عبر النظام',
        country: 'بث رقمي / دولي',
        frequency: 'بث متواصل عبر المنظومة',
        partnerName: 'موجة الأغاني العربية والإنجليزية',
        enabled: true,
        mode: 'live-stream',
        urls: [
          '/api/radio/stream?ch=songs-ar-en-live'
        ]
      }
    ],

    contractedFrequencies: [
ث فضائي      {
        partnerName: 'إذاعة القرآن الكريم -- السعودية',
        channelLabel: 'مكة المكرمة / المنطقة الغربية',
        country: 'السعودية',
        frequency: 'حسب المدينة والمنطقة (FM / MW) • فضائي نايل سات / عربسات'
      },
      {
        partnerName: 'إذاعة القرآن الكريم -- مصر',
        channelLabel: 'القاهرة الكبرى',
        country: 'مصر',
        frequency: '98.2 FM • 
ب معتمد'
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
=== 'st      }
    ],

    resolveChannelStream(channelId, streamIndex = 0) {
      const targetId = String(channelId || '').trim();
      const list = this.channels.filter((ch) => ch && ch.enabled !== false);
      if (!list.length) return null;
      const ch = (targetId && list.find((item) => item.id === targetId)) || list[0];
      const urls = Array.isArray(ch.urls) ? ch.urls.filter((u) => typeof u
 ring' && u.trim()) : [];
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
ANNELS = SANAD_RADIO_DATA.channels.map((ch) =  SANAD_RADIO_DATA.channels.forEach((ch) => {
    if (Array.isArray(ch.urls)) Object.freeze(ch.urls);
    Object.freeze(ch);
  });
  SANAD_RADIO_DATA.contractedFrequencies.forEach((freq) => Object.freeze(freq));
  Object.freeze(SANAD_RADIO_DATA.sanadProgramQueue);
  Object.freeze(SANAD_RADIO_DATA.channels);
  Object.freeze(SANAD_RADIO_DATA.contractedFrequencies);
  Object.freeze(SANAD_RADIO_DATA);

  window.SANAD_RADIO_DATA = SANAD_RADIO_DATA;
  window.SANAD_RADIO_C
H>
    Object.assign({}, ch, {
      urls: Array.isArray(ch.urls) ? ch.urls.slice() : []
    })
  );
})();