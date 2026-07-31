const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');

const BOARD_UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'board');
fs.mkdirSync(BOARD_UPLOAD_DIR, { recursive: true });

const VOLUNTEER_DOC_DIR = path.join(__dirname, '..', 'uploads', 'volunteer-docs');
fs.mkdirSync(VOLUNTEER_DOC_DIR, { recursive: true });

const IMAGE_MIME_TO_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg'
};

const VOLUNTEER_DOC_MIME_TO_EXT = {
  ...IMAGE_MIME_TO_EXT,
  'application/pdf': '.pdf'
};

const makeUpload = (dir, allowedMimeToExt, errorMessage) =>
  multer({
    storage: multer.diskStorage({
      destination: (req, file, cb) => cb(null, dir),
      filename: (req, file, cb) => cb(null, `${uuidv4()}${allowedMimeToExt[file.mimetype]}`)
    }),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      if (!allowedMimeToExt[file.mimetype]) return cb(new Error(errorMessage));
      cb(null, true);
    }
  });

const boardImageUpload = makeUpload(BOARD_UPLOAD_DIR, IMAGE_MIME_TO_EXT, 'Only PNG/JPEG images are allowed');
const volunteerDocUpload = makeUpload(VOLUNTEER_DOC_DIR, VOLUNTEER_DOC_MIME_TO_EXT, 'Only PNG/JPEG/PDF files are allowed');

module.exports = { boardImageUpload, volunteerDocUpload };
