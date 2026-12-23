
"use client";

import { useActionState, useRef } from "react";
import Image from "next/image";

import {
  Upload,
  Trash2,
  LoaderCircle,
  ImagePlus,
} from "lucide-react";

import {
  uploadProductImageAction,
  removeProductImageAction,
} from "@/actions/product-images";

type ProductImage = {
  id: string;
  url: string;
  alt: string;
  position: number;
};

type Props = {
  productId: string;
  images: ProductImage[];
};

function RemoveImageButton({
  imageId,
}: {
  imageId: string;
}) {
  const [state, formAction, pending] = useActionState(
    removeProductImageAction,
    {}
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm("Remove this product image?")) {
          event.preventDefault();
        }
      }}
    >
      <input
        type="hidden"
        name="imageId"
        value={imageId}
      />

      <button
        type="submit"
        disabled={pending}
        aria-label="Remove product image"
        className="rounded-md p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
      >
        {pending ? (
          <LoaderCircle
            size={17}
            className="animate-spin"
          />
        ) : (
          <Trash2 size={17} />
        )}
      </button>

      {state.error && (
        <p role="alert" className="text-xs text-red-600">
          {state.error}
        </p>
      )}
    </form>
  );
}

export default function ProductImageManager({
  productId,
  images,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);

  const [state, formAction, pending] = useActionState(
    uploadProductImageAction,
    {}
  );

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-slate-900">
          Product Images
        </h2>

        <span className="text-sm text-slate-500">
          {images.length} / 5 images
        </span>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {images.map((image, index) => (
          <div
            key={image.id}
            className="overflow-hidden rounded-lg border border-slate-200"
          >
            <div className="relative aspect-square bg-slate-100">
              <Image
                src={image.url}
                alt={image.alt || "Product image"}
                fill
                sizes="(max-width: 640px) 45vw, 250px"
                className="object-contain"
              />
            </div>

            <div className="flex items-center justify-between p-2">
              <span className="text-xs font-medium text-slate-600">
                {index === 0
                  ? "Main image"
                  : `Image ${index + 1}`}
              </span>

              <RemoveImageButton imageId={image.id} />
            </div>
          </div>
        ))}

        {Array.from({
          length: Math.max(0, 5 - images.length),
        }).map((_, index) => (
          <div
            key={`empty-${index}`}
            className="flex aspect-square flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50"
          >
            <ImagePlus
              size={30}
              className="text-slate-400"
            />

            <p className="mt-2 text-xs text-slate-500">
              Empty slot
            </p>
          </div>
        ))}
      </div>

      {state.error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {state.error}
        </p>
      )}

      {state.success && (
        <p
          role="status"
          className="rounded-lg bg-green-50 p-3 text-sm text-green-700"
        >
          {state.success}
        </p>
      )}

      {images.length < 5 ? (
        <form
          action={formAction}
          className="space-y-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5"
        >
          <input
            type="hidden"
            name="productId"
            value={productId}
          />

          <label
            htmlFor="product-image"
            className="block font-medium text-slate-700"
          >
            Upload a product image
          </label>

          <input
            ref={inputRef}
            id="product-image"
            name="image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
            disabled={pending}
            className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-100 file:px-4 file:py-3 file:font-medium file:text-blue-700"
          />

          <p className="text-xs text-slate-500">
            JPEG, PNG or WebP. Maximum 5 MB per image.
          </p>

          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {pending ? (
              <LoaderCircle
                size={18}
                className="animate-spin"
              />
            ) : (
              <Upload size={18} />
            )}

            {pending ? "Uploading..." : "Upload Image"}
          </button>
        </form>
      ) : (
        <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-700">
          Maximum image limit reached. Remove an existing
          image before uploading another.
        </p>
      )}
    </section>
  );
}
