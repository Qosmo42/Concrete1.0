import { createContext, useContext } from 'react'
import type { Shape } from './fxmss.ts'
import type { ExampleSelection } from './exampleRoute.ts'

type ActiveExample = ExampleSelection & {
  setShape:(shape:Shape)=>void
  setSlot:(slot:number,hash?:string)=>void
}

export const ExampleContext=createContext<ActiveExample>({
  shape:'balanced',slot:0,setShape:()=>{},setSlot:()=>{},
})
export const useExample=()=>useContext(ExampleContext)
