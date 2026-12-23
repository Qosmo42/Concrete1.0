"use client";

import Image from "next/image";
import { Swiper, SwiperSlide } from "swiper/react";
import { Navigation, Pagination, Autoplay } from "swiper/modules";

import "swiper/css";
import "swiper/css/navigation";
import "swiper/css/pagination";

export default function HeroSwiper({ images = [], variant = "hero" }) {
  const isJobs = variant === "jobs";

  return (
    <Swiper
      modules={[Navigation, Pagination, Autoplay]}
      spaceBetween={isJobs ? 16 : 0}
      slidesPerView={isJobs ? 2 : 1}
      loop={images.length > 1}
      autoplay={{
        delay: 3000,
        disableOnInteraction: false,
        pauseOnMouseEnter: true,
      }}
      breakpoints={
        isJobs
          ? {
              480: { slidesPerView: 3, spaceBetween: 16 },
              768: { slidesPerView: 4, spaceBetween: 20 },
              1024: { slidesPerView: 6, spaceBetween: 24 },
              1280: { slidesPerView: 7, spaceBetween: 24 },
            }
          : undefined
      }
      className={isJobs ? "overflow-hidden" : "h-full w-full"}
    >
      {images.map((image, index) => (
        <SwiperSlide key={image.id ?? index}>
          {isJobs ? (
            <div className="flex h-28 items-center justify-center sm:h-32">
              <Image
                src={image.job}
                width={200}
                height={120}
                alt={image.title || "NOGTECH partner"}
                sizes="(min-width: 1024px) 12vw, 40vw"
                className="h-20 w-full object-contain sm:h-24"
              />
            </div>
          ) : (
            <div className="relative h-full min-h-[520px] w-full sm:min-h-[600px] lg:min-h-[700px]">
              <Image
                src={image.job}
                fill
                sizes="100vw"
                alt="NOGTECH digital skills training"
                priority={index === 0}
                className="object-cover"
              />
            </div>
          )}
        </SwiperSlide>
      ))}
    </Swiper>
  );
}
