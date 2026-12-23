import { ikUrl } from '../../../config/images';
import { ImageWithFallback } from '../../common/ImageWithFallback';
import { Modal } from '../../common/Modal';

export default function Lightbox({ item, onClose }) {
  if (!item) return null;

  return (
    <Modal isOpen={Boolean(item)} onClose={onClose} title={item.caption} maxWidth="max-w-4xl">
      <div className="overflow-hidden rounded-xl border border-border">
        <ImageWithFallback
          src={ikUrl(item.src, { w: 1200, h: 800, q: 85 })}
          alt={item.alt}
          width={1200}
          height={800}
          containerClassName="aspect-[16/10] w-full"
        />
      </div>
      <p className="mt-3 text-sm text-text-muted">{item.alt}</p>
    </Modal>
  );
}
