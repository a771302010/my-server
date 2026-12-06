(() => {
  'use strict';

  window.SANAD_RADIO_DATA = {
    mediaFiles: [
      {
        id: 'track-01',
        title: 'المقطع الصوتي الأول (track-01.mp3)',
        type: 'audio',
        url: '/radio/track-01.mp3'
      },
      {
        id: 'track-02',
        title: 'المقطع الصوتي الثاني (track-02.mp3)',
        type: 'audio',
        url: '/radio/track-02.mp3'
      },
      {
        id: 'track-03',
        title: 'المقطع الصوتي الثالث (track-03.mp3)',
        type: 'audio',
        url: '/radio/track-03.mp3'
      },
      {
        id: 'track-04',
        title: 'المقطع الصوتي الرابع (track-04.mp3)',
        type: 'audio',
        url: '/radio/track-04.mp3'
      }
    ],
    channels: [
      {
        id: 'sanad-live-main',
        code: 'SND-01',
        name: 'راديو سند الرئيسي',
        sub: 'البث المباشر المستمر',
        country: 'INTL / YE',
        frequency: 'بث رقمي / قمر صناعي',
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
        sub: 'بث مباشر متواصل',
        country: 'INTL',
        frequency: 'Live Stream',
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
          '/radio/track-02.mp3'
        ]
      }
    ]
  };
})();