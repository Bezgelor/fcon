-- Throwaway test, not a product. It answers four questions with files on disk:
--   do an addon's chat lines reach the chat file, can an addon close that file and start the next one,
--   does ordinary chat land in the same file, and how many lines a second are too many.
-- It turns chat.saveLog on for the test and puts the player's own setting back at the end.
require "GameLib"
require "ChatSystemLib"

local RunProbe = {}
local MARK = "~RP1~"
local CHANNELS = { "Command", "System", "Debug", "Combat", "Loot", "PlayerPath", "Realm" }
local RATES = { 25, 50, 100, 200, 400, 800 }
local EVENTS = {
	"Absorption", "HealingAbsorption", "BuildSwitch", "CCState", "CCStateBreak", "Damage", "DamageShields",
	"Reflect", "MultiHit", "MultiHitShields", "Datacube", "Death", "Deflect", "DelayDeath", "Dispel",
	"DurabilityLoss", "Experience", "FallingDamage", "Heal", "MultiHeal", "Immunity", "Interrupted", "KillStreak",
	"KillPVP", "LAS", "LifeSteal", "ModifyInterruptArmor", "Modifying", "Mount", "Pet", "Resurrect", "Stealth",
	"Transference", "VitalModifier",
}

local function try(f, ...)
	local ok, v = pcall(f, ...)
	if ok then return v end
	return "ERR " .. tostring(v)
end

-- '<' starts a tag in the client's chat text, so it never goes into a line.
local function clean(v) return (tostring(v):gsub("[<>|\r\n]", "_")) end

function RunProbe:new(o)
	o = o or {}
	setmetatable(o, self)
	self.__index = self
	o.nLine, o.tCounts, o.tNotes = 0, {}, {}
	return o
end

function RunProbe:Init() Apollo.RegisterAddon(self, false, "", {}) end

function RunProbe:Write(strKind, strBody, eChannel)
	self.nLine = self.nLine + 1
	ChatSystemLib.PostOnChannel(eChannel or ChatSystemLib.ChatChannel_Debug,
		table.concat({ MARK, self.nLine, GameLib.GetTickCount(), strKind, strBody or "" }, "|"), "")
end

function RunProbe:Note(strKind, strBody)
	self.tNotes[#self.tNotes + 1] = strKind .. "|" .. clean(strBody)
	self:Write(strKind, clean(strBody))
end

function RunProbe:OnLoad()
	Apollo.RegisterSlashCommand("runprobe", "OnSlash", self)
	for _, strName in ipairs(EVENTS) do
		local strMethod = "On_" .. strName
		self[strMethod] = function(this, tArgs) this:OnCombat(strName, tArgs) end
		Apollo.RegisterEventHandler("CombatLog" .. strName, strMethod, self)
	end
	Apollo.RegisterEventHandler("UnitEnteredCombat", "OnUnitEnteredCombat", self)
	Apollo.RegisterEventHandler("ChangeWorld", "OnChangeWorld", self)
	self.tWait = ApolloTimer.Create(1.0, true, "OnWaitForWorld", self)
end

function RunProbe:OnWaitForWorld()
	local unit = GameLib.GetPlayerUnit()
	if not unit or not unit:IsValid() then return end
	self.tWait:Stop()
	self:Start()
end

-- "/runprobe" starts the test; "/runprobe some words" sends "!some words" on Say, a local test server's command.
function RunProbe:OnSlash(strCommand, strArgs)
	if not strArgs or strArgs == "" then return self:Start() end
	for _, channel in ipairs(ChatSystemLib.GetChannels()) do
		if channel:GetType() == ChatSystemLib.ChatChannel_Say then channel:Send("!" .. strArgs) end
	end
end

function RunProbe:Rotate()
	Apollo.SetConsoleVariable("chat.saveLog", false)
	Apollo.SetConsoleVariable("chat.saveLog", true)
end

function RunProbe:Start()
	if self.nStep then return end
	self.bBefore = Apollo.GetConsoleVariable("chat.saveLog")
	Apollo.SetConsoleVariable("chat.saveLog", true)
	self.nStep = 0
	self.tTimer = ApolloTimer.Create(3.0, true, "OnStep", self)
end

function RunProbe:OnStep()
	self.nStep = self.nStep + 1
	local n = self.nStep
	if n == 1 then
		self:Note("SETTING", "before=" .. tostring(self.bBefore) .. " now=" .. tostring(Apollo.GetConsoleVariable("chat.saveLog")))
		self:Note("REALM", try(GameLib.GetRealmName))
		local tVersion = try(GameLib.GetVersionInfo)
		if type(tVersion) == "table" then
			local t = {}
			for k, v in pairs(tVersion) do t[#t + 1] = k .. "=" .. tostring(v) end
			table.sort(t)
			self:Note("CLIENT", table.concat(t, " "))
		else
			self:Note("CLIENT", tVersion)
		end
		local unit = GameLib.GetPlayerUnit()
		local tPos = try(unit.GetPosition, unit)
		self:Note("SELF", table.concat({ clean(try(unit.GetId, unit)), clean(try(unit.GetLevel, unit)), clean(try(unit.GetClassId, unit)),
			clean(try(unit.GetHealth, unit)), clean(try(unit.GetMaxHealth, unit)), clean(try(unit.GetShieldCapacity, unit)) }, " "))
		if type(tPos) == "table" then self:Note("POS", string.format("%.2f %.2f %.2f", tPos.x, tPos.y, tPos.z)) end
	elseif n == 2 then
		for _, strName in ipairs(CHANNELS) do
			local eChannel = ChatSystemLib["ChatChannel_" .. strName]
			self:Write("CHANNEL", strName .. " id=" .. tostring(eChannel), eChannel)
			-- 100 numbered blocks of ten show exactly where a long line is cut.
			local t = {}
			for i = 1, 100 do t[i] = string.format("%09d,", i * 10) end
			self:Write("LONG", strName .. ":" .. table.concat(t), eChannel)
		end
	elseif n == 3 then
		-- Ordinary chat from the player, to see whether it lands in the same file.
		for _, channel in ipairs(ChatSystemLib.GetChannels()) do
			if channel:GetType() == ChatSystemLib.ChatChannel_Say then channel:Send("runprobe ordinary say line") end
		end
	elseif n == 4 then
		self:Note("ROTATE", "last line of the first file")
		self:Rotate()
		self:Note("ROTATE", "first line of the second file")
	elseif n >= 5 and n < 5 + #RATES then
		self.nRate, self.nSent, self.nFrames, self.nFlood = RATES[n - 4], 0, 0, GameLib.GetTickCount()
		self.nWorst, self.nLast = 0, self.nFlood
		self:Note("FLOOD", "rate=" .. self.nRate .. " fps=" .. clean(try(GameLib.GetFrameRate)))
		if n == 5 then Apollo.RegisterEventHandler("NextFrame", "OnFrame", self) end
	elseif n == 5 + #RATES then
		self:FloodResult()
		self.nRate = nil
		Apollo.RemoveEventHandler("NextFrame", self)
		self:Rotate()
		self:Note("LIVE", "combat events from here on; fps=" .. clean(try(GameLib.GetFrameRate)))
	elseif n % 20 == 0 and self.nCombat then
		-- One new file a minute while there is combat, as the real addon would do after a fight.
		self.nCombat = nil
		self:Rotate()
	end
end

function RunProbe:FloodResult()
	if not self.nFrames or self.nFrames == 0 then return end
	local nMs = GameLib.GetTickCount() - self.nFlood
	self:Note("FLOODED", string.format("rate=%d sent=%d ms=%d frames=%d worst_ms=%d", self.nRate, self.nSent, nMs, self.nFrames, self.nWorst))
end

function RunProbe:OnFrame()
	if not self.nRate then return end
	local nNow = GameLib.GetTickCount()
	if self.nShown ~= self.nRate then
		self.nShown = self.nRate
		self.nLast = nNow
	end
	self.nFrames = self.nFrames + 1
	self.nWorst = math.max(self.nWorst, nNow - self.nLast)
	self.nLast = nNow
	local nDue = math.floor((nNow - self.nFlood) * self.nRate / 1000)
	if nNow - self.nFlood > 2700 then
		if not self.tDone then self.tDone = {} end
		if not self.tDone[self.nRate] then
			self.tDone[self.nRate] = true
			self:FloodResult()
		end
		return
	end
	while self.nSent < nDue do
		self.nSent = self.nSent + 1
		self:Write("F", self.nRate .. " " .. self.nSent .. " Damage 1234 5678 36528 1500 120 0 0 3 1 0 -1234.56 -980.12 4321.09")
	end
end

function RunProbe:OnCombat(strName, tArgs)
	self.nCombat = (self.nCombat or 0) + 1
	self.tCounts[strName] = (self.tCounts[strName] or 0) + 1
	local t = { strName }
	for k, v in pairs(tArgs or {}) do
		local s
		if type(v) == "userdata" then
			local strId = k:sub(1, 3) == "spl" and try(v.GetId, v) or try(v.GetId, v)
			s = tostring(strId) .. ":" .. tostring(try(v.GetName, v))
		elseif type(v) == "table" then
			s = "#" .. #v
		else
			s = tostring(v)
		end
		t[#t + 1] = clean(k) .. "=" .. clean(s)
	end
	self:Write("C", table.concat(t, " "))
end

function RunProbe:OnUnitEnteredCombat(unit, bIn)
	self:Write("U", clean(try(unit.GetName, unit)) .. " " .. tostring(bIn))
end

function RunProbe:OnChangeWorld() self:Write("W", "changed world") end

function RunProbe:OnSave(eLevel)
	if eLevel ~= GameLib.CodeEnumAddonSaveLevel.Account then return end
	if self.bBefore ~= nil then Apollo.SetConsoleVariable("chat.saveLog", self.bBefore) end
	return { nLines = self.nLine, tCounts = self.tCounts, tNotes = self.tNotes, nSavedTick = GameLib.GetTickCount() }
end

local inst = RunProbe:new()
inst:Init()
