(() => {
  'use strict';

  window.SANAD_RADIO_DATA = {
    protocol: {
      name: 'SRCP',
      version: '1.0',
      segmentSpanSec: 180
    },

    sanadProgramQueue: [
      { step: 1, title: 'راديو سند -- البث المتواصل', url: '/radio/track-01.mp3' },
      { step: 2, title: 'راديو سند -- البث المتواصل', url: '/radio/track-02.mp3' },
      { step: 3, title: 'راديو سند -- البث المتواصل', url: '/radio/track-03.mp3' },
      { step: 4, title: 'راديو سند -- البث المتواصل', url: '/radio/track-04.mp3' }
    ],

    channels: [
      {
        id: 'sanad-main-wave',
        name: 'راديو سند -- البث المتواصل',
        sub: 'بث إذاعي متواصل يتكرر تلقائياً عبر النظام',
        mode: 'sanad-loop-sequence',
        urls: [
          '/radio/track-01.mp3',
          '/api/radio/stream?ch=sanad-live-main'
        ]
      },
      {
        id: 'sanad-quran-makkah',
        name: 'إذاعة القرآن الكريم -- السعودية (مكة المكرمة)',
        sub: 'موجات FM/MW حسب المنطقة • بث فضائي نايل سات / عربسات',
        mode: 'live-stream',
        urls: [
          'https://n01.radiojar.com/8s5u5tpdtwzuv',
          '/api/radio/stream?ch=quran-makkah'
        ]
      },
      {
        id: 'sanad-quran-cairo',
        name: 'إذاعة القرآن الكريم -- القاهرة',
        sub: 'القاهرة الكبرى 98.2 FM • بث فضائي معتمد',
        mode: 'live-stream',
        urls: [
          'https://stream.radiojar.com/8s5u5tpdtwzuv',
          '/api/radio/stream?ch=quran-cairo'
        ]
      },
      {
        id: 'songs-arabic-english-station',
        name: 'موجة الأغاني العربية والإنجليزية',
        sub: 'منوعات أغاني عربية وإنجليزية • بث متواصل',
        mode: 'live-stream',
        urls: [
          'https://s2.radio.co/s2b2a44c8e/listen',
          'https://ice1.somafm.com/groovesalad-128-mp3',
          '/api/radio/stream?ch=songs-ar-en-live',
          '/radio/track-02.mp3'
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
        partnerName: 'موجة الأغاني العربية والإنجليزية',
        channelLabel: 'بث منوعات عربي / إنجليزي',
        country: 'بث رقمي / دولي',
        frequency: 'بث مباشر متواصل'
      },
      {
        partnerName: 'راديو سند -- البث المركزي',
        channelLabel: 'البث المتواصل',
        country: 'الدولي / اليمن',
        frequency: 'بث رقمي / قمر صناعي معتمد'
      }
    ]
  };
})();