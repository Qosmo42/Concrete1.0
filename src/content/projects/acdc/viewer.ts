// The test photos and results shown by Viewer.astro. The images are cropped from the
// comparison figures in the thesis: figures 17, 18, 13 and 23.

export interface Photo {
  id: string;
  label: string;
  alt: string;
  height: number;
  note: string;
}

export interface View {
  id: string;
  label: string;
  /** Finishes the alt text: "<photo>. <description>." */
  description: string;
}

/** All photos are this wide. */
export const PHOTO_WIDTH = 600;

export const PHOTOS: Photo[] = [
  {
    id: 'beam',
    label: 'Rusty beams',
    alt: 'Steel beams seen from below, with large areas of red rust',
    height: 398,
    note: 'With more training images, YOLO26 finds more of the red rust and gets close to SAM 3. All the models miss the small areas of white rust.',
  },
  {
    id: 'speckled',
    label: 'White rust',
    alt: 'A grey metal surface with pale patches of white rust and a round hole',
    height: 450,
    note: 'SAM 3 finds the large patches but skips many small ones. YOLO26 finds more with more training images, but at 200 it also marks the hole as rust.',
  },
  {
    id: 'dark',
    label: 'Missed by SAM 3',
    alt: 'A dark blue surface with a pale patch of white rust around a small spot of red rust',
    height: 400,
    note: 'SAM 3 finds the small red spot but misses all the white rust around it. YOLO26 finds most of the white rust from 100 images on, but misses the red spot.',
  },
  {
    id: 'railing',
    label: 'No rust',
    alt: 'A grey metal railing above green water, with no rust',
    height: 450,
    note: 'There is nothing to find here. YOLO26 trained on 100 images marks water and plants as rust, but at 200 it correctly marks nothing. SAM 3 marks one tiny spot.',
  },
];

export const VIEWS: View[] = [
  { id: 'photo', label: 'Photo', description: 'Original photo' },
  { id: 'truth', label: 'Correct answer', description: 'Rust marked by people' },
  { id: 'sam3', label: 'SAM 3', description: 'Rust marked by SAM 3' },
  { id: 'yolo50', label: '50 images', description: 'Rust marked by YOLO26 trained on 50 images' },
  { id: 'yolo100', label: '100 images', description: 'Rust marked by YOLO26 trained on 100 images' },
  { id: 'yolo200', label: '200 images', description: 'Rust marked by YOLO26 trained on 200 images' },
];

export function imageFile(photoId: string, viewId: string): string {
  return `${photoId}-${viewId}.webp`;
}

export function imageAlt(photo: Photo, view: View): string {
  return `${photo.alt}. ${view.description}.`;
}
