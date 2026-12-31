// Settings shared by the high-temperature trials and the selected recording.
// Stroke in mm, temperatures in degrees C. Only an interactive illustration.
import {forgeModel,SteelSystem} from '../../src/physics/steel-system.js'
import fs from 'node:fs'
export const kernel=new WebAssembly.Module(fs.readFileSync('orbit/geometry/steel-hot.wasm'))
export function plan(seed,choice,extra={}){
  const original=seed===52
  const stock=original?{temperature:1159,skin:48,tool:162}:{temperature:1194,skin:57,tool:210,friction:.378}
  const profile=profiles[choice]?.[seed]
  if(choice&&!profile)throw Error('Unknown billet study '+choice+'-'+seed)
  const sys=new SteelSystem(kernel,seed,{...stock,...profile?.settings})
  const model=forgeModel(sys,extra)
  if(!original){model.stages=[];model.speed=14.87;model.dwell=.57}
  if(profile)Object.assign(model,profile.stroke)
  return {model,sys}
}
const profiles={
  ring:{
    52:{settings:{temperature:1181,skin:37,tool:216,carbon:.135,radius:17.27,height:67.72,friction:.331},stroke:{travel:53.9,stages:[12.88,29.17],speed:25.6,retreat:11.9}},
    23:{settings:{temperature:1176,skin:41,tool:227,radius:20.85,bore:13.43,height:26.8,friction:.273},stroke:{travel:20.7,speed:13.74}}
  },
  ringB:{
    52:{settings:{temperature:1173,skin:53,tool:144,radius:16.01,height:61.8,friction:.331},stroke:{travel:50.,stages:[11.99,29.02],speed:22.88,retreat:14.1}},
    23:{settings:{temperature:1194,skin:58,tool:199,radius:22.3,bore:14.86,height:24.71,friction:.171},stroke:{travel:20.3,speed:11.62}}
  },
  ringC:{
    52:{settings:{temperature:1188,skin:39,tool:226,radius:15.41,height:54.47,friction:.311},stroke:{travel:44.,stages:[12.06,27.72],speed:24.38,retreat:16.1}},
    23:{settings:{temperature:1194,skin:43,tool:215,radius:21.64,bore:12.27,height:21.16,friction:.312},stroke:{travel:15.41,speed:10.9}}
  },
  ringD:{
    52:{settings:{temperature:1177,skin:41,tool:194,radius:17.09,height:57.92,friction:.26,carbon:.144,transfer:.0097},stroke:{travel:45.3,stages:[11.88,26.72],speed:21.92,retreat:12.9}},
    23:{settings:{temperature:1187,skin:55,tool:225,radius:23.63,bore:15.14,height:27.8,friction:.092},stroke:{travel:17.1,speed:14.5}}
  },
  ringE:{
    52:{settings:{temperature:1186,skin:46,tool:207,radius:16.14,height:59.71,friction:.29,carbon:.155},stroke:{travel:41.8,stages:[12.26,29.75],speed:25.47,retreat:13.6}},
    23:{settings:{temperature:1182,skin:45,tool:224,radius:20.71,bore:12.8,height:20.98,friction:.356},stroke:{travel:11.94,speed:11.61}}
  },
  ringF:{
    52:{settings:{temperature:1167,skin:37,tool:198,radius:15.82,height:55.13,friction:.321},stroke:{travel:37.45,stages:[9.49,25.36],speed:22.73,retreat:11.12}},
    23:{settings:{temperature:1162,skin:56,tool:253,radius:21.46,bore:12.72,height:20.34,friction:.43},stroke:{travel:10.55,speed:9.76}}
  },
  ringG:{
    52:{settings:{temperature:1188,skin:39,tool:226,radius:15.41,height:54.47,friction:.311},stroke:{travel:37.11,stages:[12.06,27.72],speed:24.38,retreat:16.1}},
    23:{settings:{temperature:1194,skin:43,tool:215,radius:21.64,bore:12.27,height:21.16,friction:.312},stroke:{travel:10.54,speed:10.9}}
  },
  ringH:{
    52:{settings:{temperature:1167,skin:37,tool:198,radius:15.82,height:55.13,friction:.321},stroke:{travel:36.54,stages:[9.49,25.36],speed:22.73,retreat:11.12}},
    23:{settings:{temperature:1182,skin:45,tool:224,radius:20.71,bore:12.8,height:20.98,friction:.356},stroke:{travel:11.29,speed:11.61}}
  },
  ringI:{
    52:{settings:{temperature:1181,skin:37,tool:216,carbon:.135,radius:17.27,height:67.72,friction:.331},stroke:{travel:44.62,stages:[12.88,29.17],speed:25.6,retreat:11.9}},
    23:{settings:{temperature:1188,skin:61,tool:162,radius:17.78,bore:10.14,height:19.24,friction:.41,transfer:.0091},stroke:{travel:12.68,speed:9.95}}
  },
  ringJ:{
    52:{settings:{temperature:1173,skin:53,tool:144,radius:16.01,height:61.8,friction:.331},stroke:{travel:41.48,stages:[11.99,29.02],speed:22.88,retreat:14.1}},
    23:{settings:{temperature:1193,skin:47,tool:216,radius:19.83,bore:10.31,height:18.62,friction:.53},stroke:{travel:11.52,speed:9.52}}
  },
  ringK:{
    52:{settings:{temperature:1181,skin:37,tool:216,carbon:.135,radius:17.27,height:67.72,friction:.331},stroke:{travel:44.62,stages:[12.88,29.17],speed:25.6,retreat:11.9}},
    23:{settings:{temperature:1188,skin:61,tool:162,radius:17.78,bore:10.14,height:19.24,friction:.41,transfer:.0091},stroke:{travel:10.606,speed:9.95}}
  },
  ringL:{
    52:{settings:{temperature:1189,skin:52,tool:224,carbon:.149,radius:16.76,height:60.62,friction:.336},stroke:{travel:40.41,stages:[11.43,26.81],speed:24.6,retreat:12.37}},
    23:{settings:{temperature:1171,skin:46,tool:205,radius:19.07,bore:11.4,height:18.46,friction:.43,transfer:.0095},stroke:{travel:10.75,speed:10.61}}
  },
  horizon:{
    52:{settings:{},stroke:{travel:48,stages:[11.55,25.75]}},
    23:{settings:{},stroke:{travel:51}}
  },
  warm:{
    52:{settings:{temperature:1193,skin:32,tool:248,carbon:.142,transfer:.00891,friction:.292},stroke:{travel:51,stages:[14.76,29.36],retreat:11.71,speed:24.9}},
    23:{settings:{temperature:1199,skin:41,tool:201,carbon:.147,transfer:.00893,friction:.284},stroke:{travel:52,speed:17.91}}
  }
}
