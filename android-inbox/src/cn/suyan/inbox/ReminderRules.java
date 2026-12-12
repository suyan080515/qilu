package cn.suyan.inbox;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;

final class ReminderRules {
    private static final ZoneId EVENT_ZONE = ZoneId.of("Asia/Shanghai");
    static long studyOccurrence(long first,long earliest,String cycle) {
        if(first<0 || "once".equals(cycle)) return first;
        java.time.ZonedDateTime anchor=java.time.Instant.ofEpochMilli(first).atZone(EVENT_ZONE);
        java.time.ZonedDateTime bound=java.time.Instant.ofEpochMilli(earliest).atZone(EVENT_ZONE);
        long days=Math.max(0,java.time.temporal.ChronoUnit.DAYS.between(anchor.toLocalDate(),bound.toLocalDate()));
        int interval="weekly".equals(cycle)?7:1;
        java.time.ZonedDateTime candidate=anchor.plusDays(days/interval*interval);
        while(candidate.toInstant().toEpochMilli()<earliest||("weekdays".equals(cycle)&&candidate.getDayOfWeek().getValue()>5)) {
            candidate=candidate.plusDays(interval);
        }
        return candidate.toInstant().toEpochMilli();
    }

    private ReminderRules() {}

    static long eventMillis(String localTime) {
        try { return LocalDateTime.parse(localTime).atZone(EVENT_ZONE).toInstant().toEpochMilli(); }
        catch (DateTimeParseException failure) { return -1; }
    }

    static long triggerAt(long event, long now, boolean alreadyFired, boolean allowLate) {
        return triggerAt(event,now,alreadyFired,allowLate,30);
    }

    static long triggerAt(long event, long now, boolean alreadyFired, boolean allowLate, int leadMinutes) {
        if (alreadyFired || event <= now) return -1;
        long target = event - (leadMinutes == 0 || leadMinutes == 15 ? leadMinutes : 30) * 60_000L;
        if (target > now) return target;
        return allowLate ? Math.min(event,now+1000L) : -1;
    }
}
