import { apiCall, apiErrorMessage } from './api'

export interface FileUpload {
  id: string
  url: string
  name: string
  content_type: string
  size: number
  created_at: string
}

/** A small copy for tiles and lists; use `/api/files/{id}` to show the photo itself. */
export const thumbnailUrl = (fileId: string) => `/api/files/${fileId}/thumbnail`

export async function uploadFile(file: File): Promise<FileUpload> {
  const body = new FormData()
  body.append('file', file)
  const response = await apiCall('/api/files', { method: 'POST', body })
  if (!response.ok)
    throw new Error(await apiErrorMessage(response, 'Failed to upload file'))
  return response.json()
}
