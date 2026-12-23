import React from "react";
import ScheduleList from "./ScheduleList";

export default function StartApplication() {
  return (
    <div className="w-full h-auto bg-blue-950 p-8 flex justify-between items-center gap-4">
      <div className="w-[40%]">
        <h1 className="text-white font-bold border-l-6 border-red-800 ml-4">
          APPLY TO NOGTECH
        </h1>
        <p className="font-light text-5xl text-white pt-2">
          Start your application.
        </p>

        <p className="w-[500px] text-white/65  font-normal pt-4">
          Tell us about yourself and the course you wish to study. Our
          admissions team will contact you to explain the programme, confirm the
          training fee, discuss available class schedules, and provide the next
          start date before you make a payment.
        </p>
      </div>

      <div className="w-[60%]">
        <ScheduleList />
      </div>
    </div>
  );
}
