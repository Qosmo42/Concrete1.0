"use client";

import React from "react";
import { motion } from "motion/react";
import { DOUGH_SPRING } from "@/components/motion-primitives";
import { TESTIMONIALS } from "@/data/menu";

export function TestimonialsSection() {
  return (
    <section className="bg-surface/65 py-20 md:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={DOUGH_SPRING}
          className="max-w-xl"
        >
          <h2 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Kata Pelanggan Kami
          </h2>
        </motion.div>

        <div className="mt-10 grid grid-cols-1 gap-x-14 gap-y-10 md:grid-cols-2">
          {TESTIMONIALS.map((item, idx) => (
            <motion.figure
              key={item.id}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ ...DOUGH_SPRING, delay: idx * 0.06 }}
              className="border-t border-gold/45 pt-6"
            >
              <blockquote className="text-base leading-relaxed text-foreground sm:text-[17px]">
                {item.quote}
              </blockquote>
              <figcaption className="mt-4 text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">{item.name}</span>{" "}
                - {item.role}
              </figcaption>
            </motion.figure>
          ))}
        </div>
      </div>
    </section>
  );
}
