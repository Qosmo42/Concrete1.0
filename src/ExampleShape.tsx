import { useExample } from './ExampleContext.ts'
import { ShapeIcon } from './FxmssLesson.tsx'

export function ExampleShape({pause}:{pause?:()=>void}) {
  const {shape,setShape}=useExample()
  return <div className="sn-shapes" role="group" aria-label="FXMSS tree shape">
    {(['balanced','unbalanced'] as const).map(s=><button key={s} type="button" aria-pressed={s===shape}
      title={s==='balanced'?'Balanced FXMSS at depth 3':'Unbalanced FXMSS with depths 1 to 7'}
      onClick={()=>{pause?.();setShape(s)}}>
      <ShapeIcon shape={s}/>{s==='balanced'?'Balanced':'Unbalanced'}
    </button>)}
  </div>
}
