(() => {
  'use strict';

  window.SANAD_RADIO_DATA = {
    sanadProgramQueue: [
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-01.mp3' },
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-02.mp3' },
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-03.mp3' },
      { title: 'راديو سند -- البث المتواصل', url: '/radio/track-04.mp3' }
    ],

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
        id: 'sanad-news-24',
        name: 'بث الأخبار المباشر (24/7)',
        sub: 'متابعة إخبارية مستمرة عبر راديو سند',
        mode: 'live-stream',
        urls: [
          '/api/radio/stream?ch=news-live-24',
          '/radio/track-03.mp3'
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
        partnerName: 'راديو سند -- البث المركزي',
        channelLabel: 'البث الموحد 24/7',
        country: 'الدولي / اليمن',
        frequency: 'بث رقمي / قمر صناعي معتمد'
      }
    ]
  };
})();