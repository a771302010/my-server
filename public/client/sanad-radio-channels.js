(() => {
  'use strict';

  window.SANAD_RADIO_DATA = {
    // الفقرات والمقاطع المحلية (MP3 / MP4 / MOV) التي تُبث كفقرات متتابعة ضمن راديو سند
    sanadProgramQueue: [
      { title: 'بث راديو سند', url: '/radio/track-01.mp3' },
      { title: 'بث راديو سند', url: '/radio/track-02.mp3' },
      { title: 'بث راديو سند', url: '/radio/track-03.mp3' },
      { title: 'بث راديو سند', url: '/radio/track-04.mp3' }
    ],

    // جميع القنوات تُعرض كقنوات/موجات تابعة لراديو سند
    channels: [
      {
        id: 'sanad-main-wave',
        name: 'راديو سند -- الموجة الرئيسية',
        sub: 'بث مستمر تابع لراديو سند',
        requiresSubscription: false,
        mode: 'sanad-continuous',
        urls: [
          '/radio/track-01.mp3',
          '/api/radio/stream?ch=sanad-live-main'
        ]
      },
      {
        id: 'sanad-quran-wave',
        name: 'راديو سند -- موجة القرآن الكريم',
        sub: 'قناة القرآن الكريم ضمن شبكة راديو سند',
        requiresSubscription: true,
        mode: 'live-stream',
        urls: [
          '/api/radio/stream?ch=quran-live',
          '/radio/track-02.mp3'
        ]
      },
      {
        id: 'sanad-cairo-quran-wave',
        name: 'راديو سند -- موجة القرآن الكريم (القاهرة)',
        sub: 'بث إذاعة القرآن الكريم من القاهرة عبر راديو سند',
        requiresSubscription: true,
        mode: 'live-stream',
        urls: [
          '/api/radio/stream?ch=quran-cairo',
          '/radio/track-03.mp3'
        ]
      },
      {
        id: 'sanad-news-24-wave',
        name: 'راديو سند -- قناة الأخبار (24/7)',
        sub: 'متابعة إخبارية مستمرة 24 ساعة ضمن راديو سند',
        requiresSubscription: true,
        mode: 'live-stream',
        urls: [
          '/api/radio/stream?ch=news-live-24',
          '/radio/track-04.mp3'
        ]
      }
    ],

    // الترددات والجهات المتعاقد معها (بالاسم والدولة، وتظهر كاملة بعد الاشتراك/التفعيل)
    contractedFrequencies: [
      {
        partnerName: 'راديو سند -- البث المركزي',
        channelLabel: 'راديو سند -- الموجة الرئيسية',
        country: 'الدولي / اليمن',
        frequency: 'بث رقمي / قمر صناعي معتمد'
      },
      {
        partnerName: 'إذاعة القرآن الكريم -- القاهرة',
        channelLabel: 'راديو سند -- موجة القرآن الكريم (القاهرة)',
        country: 'مصر',
        frequency: 'FM / MW (حسب النطاق المعتمد)'
      },
      {
        partnerName: 'شبكة البث الإخباري المباشر',
        channelLabel: 'راديو سند -- قناة الأخبار (24/7)',
        country: 'بث إقليمي / دولي',
        frequency: 'بث متواصل 24/7'
      }
    ]
  };
})();