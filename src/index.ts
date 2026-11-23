import './media-wave-card';
import './media-wave-card-editor';

const CARD_VERSION = '1.0.0';

if (typeof window !== 'undefined') {
  const customCards = (window as any).customCards || [];
  const exists = customCards.some((card: any) => card?.type === 'media-wave-card');

  if (!exists) {
    customCards.push({
      type: 'media-wave-card',
      name: 'Media Wave Card',
      description:
        'Minimalist Lovelace wave visualizer for Home Assistant media players and TTS announcements, optimized for wallpanels.',
      preview: true,
      documentationURL: 'https://github.com/Lean724/media-wave-card'
    });
  }

  (window as any).customCards = customCards;
}

console.info(
  `%c MEDIA-WAVE-CARD %c v${CARD_VERSION} `,
  'color: #ffffff; background: #0284c7; font-weight: 700; border-radius: 3px 0 0 3px;',
  'color: #0284c7; background: #e0f2fe; font-weight: 700; border-radius: 0 3px 3px 0;'
);
