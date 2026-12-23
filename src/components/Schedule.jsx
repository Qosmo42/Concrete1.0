import React from "react";

export default function Schedule(props) {
  const Icon = props.scheduleObj.icon;

  return (
    <div className=" flex justify-center  items-center gap-4 border-x border-x-white">
      <div className="w-[40%] flex justify-center items-center gap-4">
        <span className="text-blue-600 p-4">
          <Icon size={22} />
        </span>
        <p className="text-white font-bold ">{props.scheduleObj.hour}</p>
      </div>
      <div className="w-[60%]">
        <p className="text-white/70 font-normal text-sm">
          {props.scheduleObj.activities}
        </p>
      </div>
    </div>
  );
}
