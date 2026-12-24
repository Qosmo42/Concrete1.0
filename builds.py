"""Designed layouts and wiring for the three reference builds. x = across, y = towards front, mm."""
def at(n,x,y,w,d,h,**k): return dict(n=n,x=x,y=y,w=w,d=d,h=h,**k)
def sq(x,y,s): return [(x+a,y+b) for a in (-s/2,s/2) for b in (-s/2,s/2)]
M,E,B="Brushless motor 2207","4-in-1 ESC","LiPo 4S 1500mAh"
LAYOUT={
"Line follower (LFR)":[at("IR sensor array",45,116,70,20,10,under=True),at("N20 gear motor",0,30,36,12,10),at("N20 gear motor",124,30,36,12,10),
  at("TB6612 motor driver",69,40,22,22,6),at("Arduino Nano",57,70,45,18,12),at("LiPo 2S 450mAh",52,4,55,30,12,holes=[])],
"Robot dog":[at("MG996R servo",x,y,20,40,40) for y in (4,236) for x in (4,136)]+[at("Buck converter (5A)",50,4,60,36,18),
  at("UBEC 6V 20A",50,46,60,28,18),at("LiPo 2S 2200mAh",62,78,35,105,18,holes=[]),at("ESP32 DevKit",4,112,28,55,12),
  at("MPU6050 IMU",70,187,21,16,4),at("PCA9685 servo driver",49,208,62,26,10)],
"Quadcopter drone":[at(M,x,y,28,28,30,holes=sq(x+14,y+14,16)) for y in (4,208) for x in (4,208)]+[at(B,82,102,75,36,35,under=True,holes=[],label=(88,120)),
  at(E,102,102,36,36,8,holes=sq(120,120,30.5),label=(120,128)),at("Flight controller",102,102,36,36,8,holes=[],label=(120,112)),at("RC receiver",109,76,22,13,5)]}
P,S,MOT="Power","Signal","Motor"
# (from part index, to part index, type, connection)
WIRES={
"Line follower (LFR)":[(5,3,P,"Battery + via switch to VM; battery - to GND"),(5,4,P,"Switched battery + to VIN; - to GND"),
  (4,3,S,"D5=PWMA D7=AIN1 D8=AIN2 D6=PWMB D9=BIN1 D10=BIN2; 5V to VCC and STBY; GND"),
  (0,4,S,"Sensor OUT1-OUT5 to A0-A4; VCC to 5V; GND"),(3,1,MOT,"AO1, AO2 to left motor"),(3,2,MOT,"BO1, BO2 to right motor")],
"Robot dog":[(6,5,P,"Battery through switch and 20 A fuse to UBEC input"),(6,4,P,"Battery (after switch) to 5 V buck input"),
  (4,7,P,"Buck set to 5.0 V to ESP32 VIN and GND"),(7,9,S,"3V3 to VCC, GPIO21=SDA, GPIO22=SCL, GND"),(7,8,S,"Same I2C bus: 3V3, GPIO21, GPIO22, GND"),
  (5,2,P,"UBEC 6 V to a power rail feeding all 12 servos; rail GND to PCA9685 GND"),
  (9,0,S,"Signal CH0-2: rear left leg (hip, thigh, knee)"),(9,1,S,"CH3-5: rear right leg"),(9,2,S,"CH6-8: front left leg"),(9,3,S,"CH9-11: front right leg")],
"Quadcopter drone":[(4,5,P,"XT60 to ESC + and - pads; 35 V low-ESR capacitor across them"),(5,6,S,"ESC to FC 8-pin cable: match pin order in both manuals"),
  (7,6,S,"5V, GND, receiver TX to FC RX, receiver RX to FC TX"),(5,0,MOT,"3 wires: motor 3 (rear left, CCW)"),(5,1,MOT,"3 wires: motor 1 (rear right, CW)"),
  (5,2,MOT,"3 wires: motor 4 (front left, CW)"),(5,3,MOT,"3 wires: motor 2 (front right, CCW)")]}
NOTES={
"Line follower (LFR)":["Mount the sensor array under the plate (dashed), 3-5 mm above the floor.","Wheels: 44 mm diameter at the sides. Put a ball caster under the plate at x=80, y=100.",
  "A full 2S battery is 8.4 V and N20 motors are often rated 6 V: cap PWM near 180 of 255."],
"Robot dog":["Only the 4 hip servos sit on this plate. The other 8 sit on the legs (leg drawing).","Do not power servos from the ESP32 or through the PCA9685 board.",
  "Use thick wire (about 14 AWG) from battery to UBEC and rail.","Buy U-brackets for MG996R and measure their holes before drilling."],
"Quadcopter drone":["Battery straps under the plate (dashed). ESC and flight controller stack above on 30.5 mm holes.",
  "First power-up with a smoke stopper and no propellers.","Check motor direction in the FC software before fitting propellers."]}
