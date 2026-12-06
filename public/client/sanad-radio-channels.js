(() => {
  'use strict';

  window.SANAD_RADIO_DATA = {
    mediaFiles: [
      {
        id: 'snd-mp3-01',
        title: 'مقطع سند الصوتي الأول (MP3)',
        type: 'audio',
        url: '/radio/media/track-01.mp3'
      },
      {
        id: 'snd-mp4-01',
        title: 'مقطع سند المرئي الأول (MP4)',
        type: 'video',
        url: '/radio/media/clip-01.mp4'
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
          '/radio/media/track-01.mp3',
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
      }
    ]
  };
})();