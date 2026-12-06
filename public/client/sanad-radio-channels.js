(() => {
  'use strict';

  window.SANAD_RADIO_DATA = {
    // تسلسل بث راديو سند الذكي: 1 -> 2 -> 3 -> 4 ثم البث المباشر / القناة اللاحقة
    sanadProgramQueue: [
      { step: 1, title: 'بث راديو سند المباشر', url: '/radio/track-01.mp3' },
      { step: 2, title: 'بث راديو سند المباشر', url: '/radio/track-02.mp3' },
      { step: 3, title: 'بث راديو سند المباشر', url: '/radio/track-03.mp3' },
      { step: 4, title: 'بث راديو سند المباشر', url: '/radio/track-04.mp3' }
    ],

    // قنوات البث ضمن راديو سند
    channels: [
      {
        id: 'sanad-main-wave',
        name: 'راديو سند -- البث المتواصل',
        sub: 'تسلسل إذاعي ذكي متواصل 24/7 يتبعه البث المباشر',
        requiresSubscription: false,
        mode: 'sanad-ai-sequence',
        urls: [
          '/api/radio/stream?ch=sanad-live-main',
          'https://n01.radiojar.com/8s5u5tpdtwzuv'
        ]
      },
      {
        id: 'sanad-quran-makkah',
        name: 'إذاعة القرآن الكريم -- السعودية (مكة المكرمة)',
        sub: 'تردد مكة المكرمة 91.5 FM • 936 AM • 17615 SW',
        requiresSubscription: true,
        mode: 'live-stream',
        urls: [
          'https://n01.radiojar.com/8s5u5tpdtwzuv',
          '/api/radio/stream?ch=quran-makkah'
        ]
      },
      {
        id: 'sanad-quran-cairo',
        name: 'إذاعة القرآن الكريم -- القاهرة',
        sub: 'تردد القاهرة الكبرى 98.2 FM • نايل سات 11766 H',
        requiresSubscription: true,
        mode: 'live-stream',
        urls: [
          'https://stream.radiojar.com/8s5u5tpdtwzuv',
          '/api/radio/stream?ch=quran-cairo'
        ]
      },
      {
        id: 'sanad-news-live',
        name: 'بث الأخبار المباشر (24/7)',
        sub: 'تغطية إخبارية مباشرة عبر راديو سند',
        requiresSubscription: true,
        mode: 'live-stream',
        urls: [
          '/api/radio/stream?ch=news-live-24',
          'https://n01.radiojar.com/8s5u5tpdtwzuv'
        ]
      }
    ],

    // جدول الترددات المعتمدة بالاسم والدولة
    contractedFrequencies: [
      {
        partnerName: 'إذاعة القرآن الكريم (السعودية)',
        channelLabel: 'مكة المكرمة',
        country: 'السعودية',
        frequency: '91.5 FM / 936 AM / 17615 SW (فضائي: 12149 H)'
      },
      {
        partnerName: 'إذاعة القرآن الكريم (مصر)',
        channelLabel: 'القاهرة الكبرى',
        country: 'مصر',
        frequency: '98.2 FM (فضائي: 11766 H)'
      },
      {
        partnerName: 'راديو سند -- البث المركزي',
        channelLabel: 'البث المتواصل 24/7',
        country: 'الدولي / اليمن',
        frequency: 'بث رقمي / قمر صناعي معتمد'
      }
    ]
  };
})();