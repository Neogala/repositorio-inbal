'use client'

import { useUploadHandlers } from '@payloadcms/ui'
import { useEffect, type ReactNode } from 'react'
import { subirImagenDirecta } from '@/lib/subir-imagen'

export function SubidaImagenDirecta({ children }: { children: ReactNode }) {
  const { setUploadHandler } = useUploadHandlers()
  useEffect(() => {
    setUploadHandler({
      collectionSlug: 'media',
      handler: ({ file, updateFilename }) => subirImagenDirecta(file, updateFilename),
    })
  }, [setUploadHandler])
  return children
}
