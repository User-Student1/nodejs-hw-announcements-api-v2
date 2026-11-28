import { v2 as cloudinary } from 'cloudinary'
import { unlink } from 'node:fs/promises'

// Uploads a local file to Cloudinary, deletes the local copy, returns the image URL
export async function uploadImageToCloudinary(filePath: string): Promise<string> {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  })

  try {
    const result = await cloudinary.uploader.upload(filePath, { folder: 'announcements' })
    return result.secure_url
  } finally {
    // Remove the temporary file whether the upload succeeded or not
    await unlink(filePath).catch(() => {})
  }
}