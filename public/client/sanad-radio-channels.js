(() => {
  'use strict';

  window.SANAD_RADIO_DATA = {
    // فقرات البث المتواصلة لراديو سند (تُدار تلقائياً كـ بث إذاعي متواصل دون إظهار ملفات)
    sanadProgramQueue: [
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-01.mp3' },
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-02.mp3' },
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-03.mp3' },
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-04.mp3' }
    ],

    // القنوات الأربع الظاهرة واحدة تحت الأخرى تحت مظلة راديو سند
    channels: [
      {
        id: 'sanad-main-wave',
        name: 'راديو سند -- البث المتواصل (24/7)',
        sub: 'بث إذاعي متواصل ومزامنة مستمرة عبر راديو سند',
        mode: 'sanad-synced-sequence',
        urls: [
          '/api/radio/stream?ch=sanad-live-main',
          '/radio/track-01.mp3'
        ]
      },
      {
        id: 'sanad-quran-makkah',
        name: 'إذاعة القرآن الكريم -- السعودية (مكة المكرمة)',
        sub: 'موجات FM/MW حسب المنطقة • بث فضائي نايل سات / عربسات',
        mode: 'live-stream',
        urls: [
          'https://n01.radiojar.com/8s5u5tpdtwzuv',
          '/api/radio/stream?ch=quran-makkah',
          '/radio/track-01.mp3'
        ]
      },
      {
        id: 'sanad-quran-cairo',
        name: 'إذاعة القرآن الكريم -- القاهرة',
        sub: 'القاهرة الكبرى 98.2 FM • بث فضائي معتمد',
        mode: 'live-stream',
        urls: [
          'https://stream.radiojar.com/8s5u5tpdtwzuv',
          '/api/radio/stream?ch=quran-cairo',
          '/radio/track-02.mp3'
        ]
      },
      {
        id: 'sanad-arabic-english-songs',
        name: 'قناة الأغاني العربية والإنجليزية (24/7)',
        sub: 'بث مباشر متواصل • أغاني عربية وموسيقى وأغاني إنجليزية مختارة',
        mode: 'live-stream',
        urls: [
          'https://s2.radio.co/s2b2a44c8e/listen',
          'https://ice1.somafm.com/groovesalad-128-mp3',
          '/api/radio/stream?ch=songs-ar-en-24',
          '/radio/track-03.mp3'
        ]
      }
    ],

    // جدول الترددات والتعاقدات حسب الدولة والاسم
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
        partnerName: 'قناة الأغاني العربية والإنجليزية',
        channelLabel: 'بث مباشر متواصل (عربي / إنجليزي)',
        country: 'دولي / بث رقمي',
        frequency: 'بث مباشر متواصل 24/7'
      },
      {
        partnerName: 'راديو سند -- البث المركزي',
        channelLabel: 'البث الموحد 24/7',
        country: 'الدولي / اليمن',
        frequency: 'بث رقمي / قمر صناعي معتمد'
      }
    ]
  };
})();