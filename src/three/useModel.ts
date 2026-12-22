import { useGLTF } from '@react-three/drei'
import { suspend } from 'suspend-react'
import { GLTFLoader, MeshoptDecoder, type GLTF } from 'three-stdlib'

/**
 * Carga el modelo. En hosting que no sirve .glb, el archivo va como
 * .glb.json ({ "glb": "<base64>" }) y se interpreta aquí sin pedir nada más.
 */
export function useModel(url: string): GLTF {
  if (url.endsWith('.glb.json')) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return suspend(async () => {
      const { glb } = (await (await fetch(url)).json()) as { glb: string }
      const bin = atob(glb)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      const loader = new GLTFLoader()
      loader.setMeshoptDecoder(typeof MeshoptDecoder === 'function' ? (MeshoptDecoder as () => unknown)() as never : MeshoptDecoder)
      return new Promise<GLTF>((res, rej) => loader.parse(bytes.buffer, '', res, rej))
    }, [url])
  }
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useGLTF(url) as unknown as GLTF
}
