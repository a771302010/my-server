(() => {
  'use strict';

  const SANAD_PRIVACY_COPY = {
    chatBanner: 'قناة تواصل مباشرة بينك وبين الطرف الآخر -- خصوصيتك محفوظة داخل منظومة سند.',
    chatStart: 'محادثة خاصة بين الطرفين عبر مسار سند المباشر، بعيداً عن الشبكات التقليدية المكشوفة.',
    callActive: 'اتصال مباشر عبر منظومة سند -- المسار مخصص بين الطرفين فقط.',
    shieldOn: 'درع الخصوصية مفعّل؛ جلسة التواصل مضبوطة لحماية خصوصيتك.',
    ladyBizNote: 'مساحة تواصل خاصة تحفظ خصوصية محادثاتك وبياناتك بينك وبين الطرف الآخر بثقة وهدوء.',
    vipNote: 'اتصال ومراسلة بأولوية عالية عبر مسار سند المباشر مع تفعيل سريع لدرع الخصوصية.',
    accurateSummary:
      'تتم المراسلات والمكالمات داخل منظومة سند عبر قنوات الربط المباشرة للمنظومة بين الطرفين لحماية خصوصية تواصلك.'
  };

  function getPrivacyMessage({ mode = 'chat', shieldActive = false, segment = 'STANDARD', tier = 'POP' } = {}) {
    if (shieldActive) return SANAD_PRIVACY_COPY.shieldOn;
    if (segment === 'LADY_BIZ') return SANAD_PRIVACY_COPY.ladyBizNote;
    if (tier === 'VIP') return SANAD_PRIVACY_COPY.vipNote;
    if (mode === 'call') return SANAD_PRIVACY_COPY.callActive;
    if (mode === 'start') return SANAD_PRIVACY_COPY.chatStart;
    return SANAD_PRIVACY_COPY.chatBanner;
  }

  window.SanadPrivacyCopy = Object.freeze({
    messages: Object.freeze(SANAD_PRIVACY_COPY),
    getPrivacyMessage
  });
})();