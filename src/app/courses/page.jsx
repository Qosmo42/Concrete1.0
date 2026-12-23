import Begin from "@/components/Begin";
import Bootcamps from "@/components/Bootcamps";
import Catalogue from "@/components/Catalogue";
import Programs from "@/components/Programs";
import Searchcourse from "@/components/Searchcourse";
import React from "react";

import { Ca } from "zod/v4/locales";

export default function page() {
  return (
    <>
      <div>
        <Programs />
        <Bootcamps />
        <Catalogue />
        <Searchcourse />
        <Begin />
      </div>
    </>
  );
}
