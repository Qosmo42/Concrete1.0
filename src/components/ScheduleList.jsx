"use client";
import React from "react";
import { IoMdTime } from "react-icons/io";
import { BsTelephoneX } from "react-icons/bs";
import { TbRadio } from "react-icons/tb";
import Schedule from "./Schedule";
export default function ScheduleList() {
  const schedulesData = [
    {
      id: 1,
      hour: "3 minutes",
      activities: "Four short steps",
      icon: IoMdTime,
    },

    {
      id: 2,
      hour: "24 hours",
      activities: "An adviser follows up within a working day.",
      icon: BsTelephoneX,
    },
    {
      id: 3,
      hour: "24 hours",
      activities: "Pay in full, or 60% upfront and 40% balance before the due date",
      icon: TbRadio,
    },
  ];
  return (
    <div>
        {schedulesData.map((schedule) => (        
        <Schedule key ={schedule.id} scheduleObj = {schedule}/>
        ))}
    </div>
  )
  
  
}
