var express = require("express");
var router = express.Router();
let upload = require('../utils/upload')
let fs = require('fs')
let path = require('path')

router.post('/one_file', upload.single('file'), function (req, res, next) {
    if (!req.file) {
        res.status(404).send({
            message: "file khong duoc de trong"
        })
        return
    }
    res.send({
        filename: req.file.filename,
        path: req.file.path,
        size: req.file.size
    })
})
router.post('/multiple_file', upload.array('files'), function (req, res, next) {
    if (!req.files) {
        res.status(404).send({
            message: "file khong duoc de trong"
        })
        return
    }
    res.send(req.files.map(f => {
        return {
            filename: f.filename,
            path: f.path,
            size: f.size
        }
    }))
})


router.get('/', function (req, res, next) {
    let uploadDir = path.join(__dirname, '..', 'uploads')
    fs.readdir(uploadDir, function (err, files) {
        if (err) {
            return res.status(500).send({ message: "khong the doc thu muc uploads" })
        }
        res.send(files.map(function (filename) {
            return {
                filename: filename,
                url: '/api/v1/upload/' + filename
            }
        }))
    })
})

router.get('/:filename', function (req, res, next) {
    let uploadDir = path.join(__dirname, '..', 'uploads')
    let filePath = path.join(uploadDir, req.params.filename)

    fs.access(filePath, fs.constants.F_OK, function (err) {
        if (err) {
            return res.status(404).send({ message: "khong tim thay file" })
        }
        res.sendFile(filePath)
    })
})


module.exports = router;