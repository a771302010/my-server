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

    // قنوات البث الظاهرة واحدة تحت الأخرى تحت مظلة راديو سند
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
        sub: 'تردد مكة المكرمة 91.5 FM • 936 AM • 17615 SW • فضائي 12149 H',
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
        sub: 'تردد القاهرة 98.2 FM • فضائي 11766 H',
        mode: 'live-stream',
        urls: [
          'https://stream.radiojar.com/8s5u5tpdtwzuv',
          '/api/radio/stream?ch=quran-cairo',
          '/radio/track-02.mp3'
        ]
      },
      {
        id: 'sanad-bbc-arabic-news',
        name: 'BBC عربي -- بث الأخبار (لندن / 24/7)',
        sub: 'متابعة إخبارية مستمرة عبر راديو سند',
        mode: 'live-stream',
        urls: [
          'https://stream.live.vc.bbcmedia.co.uk/bbc_arabic_radio',
          '/api/radio/stream?ch=news-bbc-arabic',
          '/radio/track-03.mp3'
        ]
      }
    ],

    // جدول الترددات والتعاقدات حسب الدولة والاسم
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
        partnerName: 'BBC عربي -- لندن',
        channelLabel: 'بث الأخبار المستمر',
        country: 'المملكة المتحدة / دولي',
        frequency: 'بث رقمي / موجات معتمدة'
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