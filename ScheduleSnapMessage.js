// ==SE_module==
// name: custom_multi_scheduler
// displayName: Custom Multi Scheduler
// description: Schedule text or photo messages to multiple friends from chat feed. Recurring daily option. Enter comma-separated usernames for friends. Button now in three dots menu.
// version: 1.2
// author: Grok-assisted
// minSEVersion: Versions after 20/08/24
// credits: rhunk & bocajthomas & ΞTΞRNAL
// ==/SE_module==

var networking = require("networking");
var messaging = require("messaging");
var config = require("config");
var im = require("interface-manager");
var ipc = require("ipc");
var hooker = require("hooker");
var events = require("events");

var hasShownWelcome = "hasShownWelcome_custom_multi_scheduler";
if (!config.getBoolean(hasShownWelcome, false)) {
    longToast("Custom Multi Scheduler v1.2 installed! Scheduler now in three dots menu on chat feed.");
    config.setBoolean(hasShownWelcome, true, true);
    config.save();
}

var tasksKey = "scheduled_tasks_custom_multi";
var tasks = [];
function loadTasks() {
    var json = config.get(tasksKey, "[]");
    tasks = JSON.parse(json);
}
loadTasks();

function saveTasks() {
    config.set(tasksKey, JSON.stringify(tasks), true);
    config.save();
}

function checkAndExecute() {
    var now = Date.now();
    var updated = false;
    for (var i = tasks.length - 1; i >= 0; i--) {
        var task = tasks[i];
        if (task.time <= now) {
            task.friends.forEach(function(convId) {
                if (task.content.type === 'text') {
                    messaging.sendChatMessage(convId, task.content.value, function(error) {
                        if (error) longToast("Send error to " + convId + ": " + JSON.stringify(error));
                        else longToast("Text sent to " + convId);
                    });
                } else if (task.content.type === 'photo') {
                    messaging.sendMediaMessage(convId, task.content.value, true, function(error) {
                        if (error) longToast("Photo send error to " + convId + ": " + JSON.stringify(error));
                        else longToast("Photo sent to " + convId);
                    });
                }
            });
            if (task.recurring) {
                task.time += 86400000; // Daily recurring
                updated = true;
            } else {
                tasks.splice(i, 1);
                updated = true;
            }
        }
    }
    if (updated) saveTasks();
}
setInterval(checkAndExecute, 60000); // Check every minute

// Add to three dots / overflow menu on friend feed / chat list
im.create("friendFeedOverflowMenu", function(builder, args) {
    builder.menuItem("Scheduler", function() {
        openFriendSelector();
    });
});

// Dialogs remain the same (friend selector, content, schedule)
function openFriendSelector() {
    var friendsStr = "";
    im.create("friendSelectorDialog", function(builder) {
        builder.text("Enter friends (comma-separated usernames, e.g., friend1,friend2)");
        builder.textInput("Friends", "", function(value) { friendsStr = value; }).singleLine(true);
        builder.button("Next", function() {
            if (!friendsStr.trim()) {
                longToast("Enter at least one friend");
                return;
            }
            openContentSelector(friendsStr.split(",").map(function(s) { return s.trim(); }));
        });
    });
}

function openContentSelector(usernames) {
    var text = "";
    im.create("contentDialog", function(builder) {
        builder.text("Choose content");
        builder.textInput("Text message (optional if picking photo)", "", function(value) { text = value; }).singleLine(true);
        builder.button("Use Text", function() {
            if (!text.trim()) {
                longToast("Enter text");
                return;
            }
            resolveIdsAndSchedule(usernames, {type: 'text', value: text});
        });
        builder.button("Pick Photo from Gallery", function() {
            var media = require("media");
            media.selectMediaFromGallery("image", function(uri) {
                if (!uri) {
                    longToast("No photo selected");
                    return;
                }
                resolveIdsAndSchedule(usernames, {type: 'photo', value: uri});
            });
        });
    });
}

function resolveIdsAndSchedule(usernames, content) {
    var convIds = [];
    var pending = usernames.length;
    usernames.forEach(function(username) {
        messaging.getConversationIdByUsername(username, function(id, error) {
            if (error || !id) {
                longToast("Invalid friend: " + username);
            } else {
                convIds.push(id);
            }
            pending--;
            if (pending === 0) {
                if (convIds.length === 0) {
                    longToast("No valid friends found");
                    return;
                }
                openScheduleSelector(convIds, content);
            }
        });
    });
}

function openScheduleSelector(convIds, content) {
    var timeStr = "";
    var isRecurring = false;
    im.create("scheduleDialog", function(builder) {
        builder.text("Set schedule");
        builder.textInput("Custom time (DD M YYYY HH MM)", "", function(value) { timeStr = value; }).singleLine(true);
        builder.checkBox("Recurring daily", function(checked) { isRecurring = checked; });
        builder.button("Schedule", function() {
            var parts = timeStr.split(" ").map(Number);
            if (parts.length !== 5) {
                longToast("Invalid format: Use DD M YYYY HH MM");
                return;
            }
            var [day, month, year, hour, min] = parts;
            var target = new Date(year, month - 1, day, hour, min, 0).getTime();
            if (isNaN(target) || target <= Date.now()) {
                longToast("Invalid or past time");
                return;
            }
            tasks.push({friends: convIds, content: content, time: target, recurring: isRecurring});
            saveTasks();
            longToast("Scheduled for " + new Date(target).toLocaleString());
        });
    });
}

module.onUnload = function() {
    longToast("Custom Multi Scheduler unloaded");
};
