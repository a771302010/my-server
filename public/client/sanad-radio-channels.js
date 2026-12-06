(() => {
  'use strict';

  window.SANAD_RADIO_DATA = {
    mediaFiles: [
      {
        id: 'media-01',
        title: 'مقطع صوتي رئيسي (MP3)',
        type: 'audio',
        url: '/radio/track-01.mp3',
        note: 'ضع ملفات MP3 داخل مجلد البث الصوتي'
      },
      {
        id: 'media-02',
        title: 'مقطع مرئي / صوتي (MP4)',
        type: 'video',
        url: '/radio/clip-01.mp4',
        note: 'ضع ملفات MP4 هنا لتشغيلها مباشرة'
      }
    ],
    channels: [
      {
        id: 'sanad-live-main',
        code: 'SND-01',
        name: 'راديو سند الرئيسي',
        sub: 'البث الرئيسي المستمر',
        country: 'INTL / YE',
        frequency: 'بث رقمي / قمر صناعي معتمد',
        partner: 'منظومة سند',
        urls: [
          '/radio/track-01.mp3',
          '/api/radio/stream?ch=sanad-live-main'
        ]
      },
      {
        id: 'quran-live',
        code: 'QRN-02',
        name: 'إذاعة القرآن الكريم المباشرة',
        sub: 'تلاوات مباشرة متواصلة',
        country: 'INTL',
        frequency: 'Stream / Sat-Feed',
        partner: 'قناة متعاقد معها',
        urls: [
          'https://n01.radiojar.com/8s5u5tpdtwzuv',
          '/api/radio/stream?ch=quran-live'
        ]
      },
      {
        id: 'partner-freq-03',
        code: 'PRT-03',
        name: 'قناة الشركاء والترددات المعتمدة',
        sub: 'تعاقد إذاعي وترددات حسب الدولة',
        country: 'حسب التعاقد',
        frequency: 'FM / MW / Sat',
        partner: 'جهة متعاقد معها',
        urls: [
          '/api/radio/stream?ch=sanad-live-intl',
          '/radio/track-01.mp3'
        ]
      }
    ]
  };
})();