var express = require("express");
var router = express.Router();
let multer = require('multer')
let crypto = require('crypto')
let ExcelJS = require('exceljs')
let { checkLogin, CheckPermission } = require('../utils/authHandler')
let { userCreateValidator
    , userUpdateValidator
    , handleResultValidator } = require('../utils/validatorHandler')
let userController = require("../controllers/users");
let userModel = require("../schemas/users");
let roleModel = require("../schemas/roles");
let { sendUserPassword } = require('../utils/senMailHandler')

let importUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: function (req, file, cb) {
        let allowMimes = [
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        ]
        if (allowMimes.includes(file.mimetype)) return cb(null, true)
        cb(new Error('chi ho tro file excel .xls/.xlsx'))
    }
})

function randomPassword(length) {
    let result = ''
    while (result.length < length) {
        result += crypto.randomBytes(length).toString('base64').replace(/[^a-zA-Z0-9]/g, '')
    }
    return result.slice(0, length)
}


router.get("/", checkLogin, CheckPermission("ADMIN")
    , async function (req, res, next) {
        let users = await userController.GetAllUser();
        res.send(users);
    });

router.get("/:id", async function (req, res, next) {
    try {
        let result = await userModel
            .find({ _id: req.params.id, isDeleted: false })
        if (result.length > 0) {
            res.send(result);
        }
        else {
            res.status(404).send({ message: "id not found" });
        }
    } catch (error) {
        res.status(404).send({ message: "id not found" });
    }
});

router.post("/", userCreateValidator, handleResultValidator,
    async function (req, res, next) {
        try {
            let newItem = userController.CreateAnUser(
                req.body.username,
                req.body.password, req.body.email, req.body.fullName,
                req.body.avatarUrl, req.body.role, req.body.status, req.body.loginCount
            )
            await newItem.save();

            // populate cho đẹp
            let saved = await userModel
                .findById(newItem._id)
            res.send(saved);
        } catch (err) {
            res.status(400).send({ message: err.message });
        }
    });

router.put("/:id", userUpdateValidator, handleResultValidator, async function (req, res, next) {
    try {
        let id = req.params.id;
        //c1
        let updatedItem = await
            userModel.findByIdAndUpdate(id, req.body, { new: true });

        if (!updatedItem)
            return res.status(404).send({ message: "id not found" });
        //c2
        // let updatedItem = await userModel.findById(id);
        // if (updatedItem) {
        //     let keys = Object.keys(req.body);
        //     for (const key of keys) {
        //         getUser[key] = req.body[key]
        //     }
        // }
        // await updatedItem.save()
        let populated = await userModel
            .findById(updatedItem._id)
        res.send(populated);
    } catch (err) {
        res.status(400).send({ message: err.message });
    }
});

router.delete("/:id", async function (req, res, next) {
    try {
        let id = req.params.id;
        let updatedItem = await userModel.findByIdAndUpdate(
            id,
            { isDeleted: true },
            { new: true }
        );
        if (!updatedItem) {
            return res.status(404).send({ message: "id not found" });
        }
        res.send(updatedItem);
    } catch (err) {
        res.status(400).send({ message: err.message });
    }
});

router.post('/import', importUpload.single('file'), async function (req, res, next) {
    try {
        if (!req.file) {
            return res.status(400).send({ message: 'file khong duoc de trong' })
        }

        let userRole = await roleModel.findOne({ name: { $regex: /^user$/i }, isDeleted: false })
        if (!userRole) {
            userRole = await roleModel.create({
                name: 'user',
                description: 'default user role'
            })
        }

        let workbook = new ExcelJS.Workbook()
        await workbook.xlsx.load(req.file.buffer)
        let worksheet = workbook.worksheets[0]
        if (!worksheet) {
            return res.status(400).send({ message: 'file excel khong co sheet' })
        }

        let created = []
        let skipped = []

        for (let i = 2; i <= worksheet.rowCount; i++) {
            let row = worksheet.getRow(i)
            let username = String(row.getCell(1).text || '').trim()
            let email = String(row.getCell(2).text || '').trim().toLowerCase()

            if (!username || !email) {
                skipped.push({ row: i, reason: 'thieu username/email' })
                continue
            }

            let existed = await userModel.findOne({
                $or: [{ username: username }, { email: email }]
            })
            if (existed) {
                skipped.push({ row: i, username: username, email: email, reason: 'username/email da ton tai trong he thong' })
                continue
            }

            try {
                let plainPassword = randomPassword(16)
                let newUser = new userModel({
                    username: username,
                    email: email,
                    password: plainPassword,
                    role: userRole._id
                })
                await newUser.save()

                try {
                    await sendUserPassword(email, username, plainPassword)
                    created.push({ username: username, email: email, mailSent: true })
                } catch (mailErr) {
                    created.push({ username: username, email: email, mailSent: false, mailError: mailErr.message })
                }
            } catch (saveErr) {
                skipped.push({ row: i, username: username, email: email, reason: saveErr.message })
            }
        }

        res.send({
            totalRows: Math.max(worksheet.rowCount - 1, 0),
            createdCount: created.length,
            skippedCount: skipped.length,
            created: created,
            skipped: skipped
        })
    } catch (err) {
        res.status(400).send({
            message: err.message,
            hint: 'kiem tra dinh dang file (.xlsx) va ten cot username,email'
        })
    }
})

module.exports = router;