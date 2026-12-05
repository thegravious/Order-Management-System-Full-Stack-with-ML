import mongoose from 'mongoose';

const BUCKET_NAME = 'orderImages';
let imageBucket = null;

export function getImageBucket() {
  const db = mongoose.connection.db;

  if (!db || mongoose.connection.readyState !== 1) {
    throw new Error('MongoDB is not connected');
  }

  if (!imageBucket) {
    imageBucket = new mongoose.mongo.GridFSBucket(db, {
      bucketName: BUCKET_NAME,
    });
  }

  return imageBucket;
}

function getObjectId(id) {
  if (!mongoose.mongo.ObjectId.isValid(String(id || ''))) {
    throw new Error('Invalid GridFS image ID');
  }

  return new mongoose.mongo.ObjectId(String(id));
}

export function saveImageToGridFS({
  buffer,
  filename,
  contentType,
  metadata = {},
}) {
  if (!Buffer.isBuffer(buffer)) {
    throw new Error('A valid image buffer is required');
  }

  return new Promise((resolve, reject) => {
    const uploadStream = getImageBucket().openUploadStream(
      filename,
      { contentType, metadata }
    );

    uploadStream.once('error', reject);

    uploadStream.once('finish', () => {
      resolve({
        id: uploadStream.id,
        filename: uploadStream.filename,
      });
    });

    uploadStream.end(buffer);
  });
}

export async function getImageBufferFromGridFS(id) {
  const objectId = getObjectId(id);
  const downloadStream = getImageBucket().openDownloadStream(objectId);
  const chunks = [];

  for await (const chunk of downloadStream) {
    chunks.push(chunk);
  }

  const buffer = Buffer.concat(chunks);

  if (!buffer.length) {
    throw new Error('The stored image is empty');
  }

  return buffer;
}

/**
 * Marks uploaded temporary images as belonging to a successfully
 * created order. The operation verifies that every requested image exists.
 */
export async function markImagesAsCommitted(imageIds = [], orderId) {
  const ids = [...new Set(
    imageIds.map((id) => String(id || '').trim()).filter(Boolean)
  )];

  if (!ids.length) return;

  if (!orderId) {
    throw new Error('Order ID is required to commit images');
  }

  const objectIds = ids.map(getObjectId);
  const filesCollection = mongoose.connection.db.collection(
    `${BUCKET_NAME}.files`
  );

  const existing = await filesCollection
    .find({ _id: { $in: objectIds } })
    .toArray();

  if (existing.length !== objectIds.length) {
    throw new Error('One or more uploaded images could not be found');
  }

  for (const file of existing) {
    const status = file.metadata?.status;
    const existingOrderId = file.metadata?.orderId;

    if (
      status === 'committed' &&
      String(existingOrderId) === String(orderId)
    ) {
      continue;
    }

    if (status !== 'temporary') {
      throw new Error(
        'An image is not temporary or is already attached to another order'
      );
    }
  }

  await filesCollection.updateMany(
    {
      _id: { $in: objectIds },
      'metadata.status': 'temporary',
    },
    {
      $set: {
        'metadata.status': 'committed',
        'metadata.orderId': String(orderId),
        'metadata.committedAt': new Date(),
      },
    }
  );

  const verified = await filesCollection.countDocuments({
    _id: { $in: objectIds },
    'metadata.status': 'committed',
    'metadata.orderId': String(orderId),
  });

  if (verified !== objectIds.length) {
    throw new Error('Could not commit every order image');
  }
}

/**
 * Used only if order creation has to be rolled back after image commitment.
 */
export async function revertImagesToTemporary(imageIds = [], orderId) {
  const ids = [...new Set(
    imageIds.map((id) => String(id || '').trim()).filter(Boolean)
  )];

  if (!ids.length || !orderId) return;

  const objectIds = ids.map(getObjectId);
  const filesCollection = mongoose.connection.db.collection(
    `${BUCKET_NAME}.files`
  );

  await filesCollection.updateMany(
    {
      _id: { $in: objectIds },
      'metadata.status': 'committed',
      'metadata.orderId': String(orderId),
    },
    {
      $set: {
        'metadata.status': 'temporary',
      },
      $unset: {
        'metadata.orderId': '',
        'metadata.committedAt': '',
      },
    }
  );
}

/**
 * Only temporary images can be deleted through this function.
 * Committed order images are protected.
 */
export async function deleteTemporaryImage(id) {
  const objectId = getObjectId(id);
  const bucket = getImageBucket();
  const filesCollection = mongoose.connection.db.collection(
    `${BUCKET_NAME}.files`
  );

  const file = await filesCollection.findOne({ _id: objectId });

  if (!file) {
    return { deleted: false, reason: 'not-found' };
  }

  if (file.metadata?.status !== 'temporary') {
    return { deleted: false, reason: 'committed' };
  }

  await bucket.delete(objectId);

  return { deleted: true };
}

/**
 * Cleans up abandoned temporary uploads older than the supplied age.
 * This is called during upload requests; it does not affect committed files.
 */
export async function cleanupExpiredTemporaryImages(
  maxAgeHours = 24
) {
  const cutoff = new Date(
    Date.now() - maxAgeHours * 60 * 60 * 1000
  );

  const filesCollection = mongoose.connection.db.collection(
    `${BUCKET_NAME}.files`
  );

  const expired = await filesCollection
    .find({
      'metadata.status': 'temporary',
      'metadata.uploadedAt': { $lt: cutoff },
    })
    .project({ _id: 1 })
    .toArray();

  const bucket = getImageBucket();
  let deleted = 0;

  for (const file of expired) {
    try {
      await bucket.delete(file._id);
      deleted += 1;
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.error(
          'Failed to clean expired temporary image:',
          file._id.toString(),
          error.message
        );
      }
    }
  }

  return deleted;
}