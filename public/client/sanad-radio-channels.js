(() => {
  'use strict';

  window.SANAD_RADIO_DATA = {
    // فقرات البث المتواصل لراديو سند (تُشغّل كـ بث موحد دون إظهار أرقام أو مسارات ملفات للعميل)
    sanadProgramQueue: [
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-01.mp3' },
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-02.mp3' },
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-03.mp3' },
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-04.mp3' }
    ],

    // القنوات الظاهرة للعميل واحدة تحت الأخرى ضمن مظلة راديو سند
    channels: [
      {
        id: 'sanad-main-wave',
        name: 'راديو سند -- البث المتواصل (24/7)',
        sub: 'بث موحد متزامن للجميع عبر راديو سند',
        mode: 'sanad-synced-sequence',
        urls: [
          '/api/radio/stream?ch=sanad-live-main',
          '/radio/track-01.mp3'
        ]
      },
      {
        id: 'sanad-quran-makkah',
        name: 'إذاعة القرآن الكريم -- السعودية (مكة المكرمة)',
        sub: 'تردد مكة المكرمة 91.5 FM • 936 AM • 17615 SW • فضائي 12149 H',
        mode: 'live-stream',
        urls: [
          'https://n01.radiojar.com/8s5u5tpdtwzuv',
          '/api/radio/stream?ch=quran-makkah'
        ]
      },
      {
        id: 'sanad-quran-cairo',
        name: 'إذاعة القرآن الكريم -- القاهرة',
        sub: 'تردد القاهرة 98.2 FM • فضائي 11766 H',
        mode: 'live-stream',
        urls: [
          'https://stream.radiojar.com/8s5u5tpdtwzuv',
          '/api/radio/stream?ch=quran-cairo'
        ]
      },
      {
        id: 'sanad-arabic-news-24',
        name: 'قناة الأخبار العربية المباشرة (24/7)',
        sub: 'تغطية إخبارية عربية مستمرة على مدار الساعة',
        mode: 'live-stream',
        urls: [
          'https://live-hls-web-aje.getaj.net/AJE/index.m3u8',
          '/api/radio/stream?ch=news-arabic-24',
          '/radio/track-01.mp3'
        ]
      }
    ],

    // الترددات والتعاقدات حسب الدولة والاسم (يسهل إضافة أي دولة أو قناة متعاقد معها)
    contractedFrequencies: [
      {
        partnerName: 'إذاعة القرآن الكريم -- السعودية',
        channelLabel: 'مكة المكرمة',
        country: 'السعودية',
        frequency: '91.5 FM / 936 AM / 17615 SW (فضائي: 12149 H)'
      },
      {
        partnerName: 'إذاعة القرآن الكريم -- مصر',
        channelLabel: 'القاهرة الكبرى',
        country: 'مصر',
        frequency: '98.2 FM (فضائي: 11766 H)'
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