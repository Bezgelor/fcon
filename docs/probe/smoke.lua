-- lua5.1 docs/runs/probe/smoke.lua : runs the probe against a small stand-in for the game.
function require() end
local ev, timers, vars, files, now = {}, {}, { ["chat.saveLog"] = false }, {}, 0
local addon
Apollo = {
	RegisterAddon = function(a) addon = a end, RegisterSlashCommand = function() end,
	RegisterEventHandler = function(e, m, a) assert(type(a[m]) == "function", m) ev[e] = function(...) a[m](a, ...) end end,
	RemoveEventHandler = function(e) ev[e] = nil end,
	GetConsoleVariable = function(k) return vars[k] end,
	SetConsoleVariable = function(k, v) if v and not vars[k] then files[#files + 1] = {} end vars[k] = v end,
}
ApolloTimer = { Create = function(_, _, m, a) local t = { on = true, Stop = function(s) s.on = false end } timers[m] = function() if t.on then a[m](a) end end return t end }
local unit = { IsValid = function() return true end, GetId = function() return 7 end, GetLevel = function() return 3 end, GetClassId = function() return 1 end,
	GetHealth = function() return 10 end, GetMaxHealth = function() return 10 end, GetShieldCapacity = function() return 1 end,
	GetPosition = function() return { x = 1, y = 2, z = 3 } end, GetName = function() return "Test <Unit>" end }
GameLib = { CodeEnumAddonSaveLevel = { Account = 1 }, GetPlayerUnit = function() return unit end, GetTickCount = function() return now end,
	GetRealmName = function() return "Test" end, GetVersionInfo = function() return { nBuildNumber = 16042 } end, GetFrameRate = function() return 60 end }
ChatSystemLib = { ChatChannel_Say = 4, ChatChannel_Debug = 3, GetChannels = function() return {} end,
	PostOnChannel = function(_, s) if vars["chat.saveLog"] then assert(not s:find("[<>]")) local f = files[#files] f[#f + 1] = s end end }
dofile((arg[0]:gsub("smoke.lua$", "")) .. "RunProbe/RunProbe.lua")
addon:OnLoad() timers.OnWaitForWorld()
for _ = 1, 11 do timers.OnStep() for _ = 1, 180 do now = now + 16.6 if ev.NextFrame then ev.NextFrame() end end end
ev.CombatLogDamage({ nDamageAmount = 5, bTargetKilled = true })
local saved = addon:OnSave(1)
assert(#files == 3, "expected three files, got " .. #files)
assert(vars["chat.saveLog"] == false and saved.tCounts.Damage == 1)
local n = 0 for _, s in ipairs(files[2]) do if s:find("|F|", 1, true) then n = n + 1 end end
print("files", #files, "flood lines", n, "notes", #saved.tNotes, files[3][#files[3]])
