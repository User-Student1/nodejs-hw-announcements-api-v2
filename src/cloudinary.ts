import { v2 as cloudinary } from 'cloudinary'
import { unlink } from 'node:fs/promises'

export interface UploadedImage {
  url: string
  publicId: string
}

function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  })
}

// Uploads a local file to Cloudinary, deletes the local copy,
// returns the image URL and its public_id (needed to delete it later)
export async function uploadImageToCloudinary(filePath: string): Promise<UploadedImage> {
  configureCloudinary()

  try {
    const result = await cloudinary.uploader.upload(filePath, { folder: 'announcements' })
    return { url: result.secure_url, publicId: result.public_id }
  } finally {
    // Remove the temporary file whether the upload succeeded or not
    await unlink(filePath).catch(() => {})
  }
}

// Deletes an image from Cloudinary by its public_id
export async function deleteImageFromCloudinary(publicId: string): Promise<void> {
  configureCloudinary()
  await cloudinary.uploader.destroy(publicId)
}