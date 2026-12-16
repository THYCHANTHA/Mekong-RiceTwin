import { useLayoutEffect, useMemo } from 'react'
import { useLoader } from '@react-three/fiber'
import { SRGBColorSpace, TextureLoader } from 'three'
import { farmerPlacements, farmerPosition } from '../../viz/scenery'
import { AssetBoundary, CAMBODIA_WORKER_SPRITES } from './cc0Assets'
import { farmState } from './farmTestHook'

const WORKER_HEIGHT = 1.8

function PhotoWorkers() {
  const textures = useLoader(TextureLoader, CAMBODIA_WORKER_SPRITES)
  const workers = useMemo(() => farmerPlacements().slice(0, textures.length), [textures.length])

  useLayoutEffect(() => {
    textures.forEach((texture) => {
      texture.colorSpace = SRGBColorSpace
      texture.needsUpdate = true
    })
    const scenery = farmState().scenery
    scenery.farmers = workers.length
    scenery.photographicWorkers = workers.length
    scenery.farmerActivity = null
    scenery.farmerPose = null
    scenery.peopleModel = 'photographic'
    farmState().assets.people = 'photographic'
    farmState().assets.workersPhoto = 'photographic'
  }, [textures, workers.length])

  return (
    <group name="photographic-field-workers">
      {workers.map((worker, index) => {
        const texture = textures[index]
        const position = farmerPosition(worker)
        const width = WORKER_HEIGHT * texture.image.width / texture.image.height
        return (
          <sprite
            key={worker.id}
            name={`photographic-${worker.id}`}
            position={[position.x, WORKER_HEIGHT / 2 - 0.1, position.z]}
            scale={[width, WORKER_HEIGHT, 1]}
            frustumCulled={false}
            raycast={() => null}
          >
            <spriteMaterial map={texture} transparent alphaTest={0.01} depthWrite={false} toneMapped={false} />
          </sprite>
        )
      })}
    </group>
  )
}

function MissingPhotoWorkers() {
  useLayoutEffect(() => {
    const scenery = farmState().scenery
    scenery.farmers = 0
    scenery.photographicWorkers = 0
    scenery.peopleModel = null
    scenery.farmerActivity = null
    scenery.farmerPose = null
    farmState().assets.people = 'fallback'
    farmState().assets.workersPhoto = 'fallback'
  }, [])
  return null
}

export function PhotographicWorkers() {
  return (
    <AssetBoundary name="workers-photo" fallback={<MissingPhotoWorkers />}>
      <PhotoWorkers />
    </AssetBoundary>
  )
}
