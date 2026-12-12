package cn.suyan.inbox;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

final class WidgetCalendar {
    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    static final int MAX_DAYS_AHEAD = 7;

    private WidgetCalendar() {}

    static LocalDate today(Instant now) {
        return now.atZone(ZONE).toLocalDate();
    }

    static Instant nextRefresh(Instant now) {
        return today(now).plusDays(1).atStartOfDay(ZONE).plusSeconds(1).toInstant();
    }

    static LocalDate displayDay(LocalDate today, long anchor, int offset) {
        return today.toEpochDay()==anchor?today.plusDays(Math.max(0, Math.min(MAX_DAYS_AHEAD, offset))):today;
    }

    static int week(LocalDate firstDay, LocalDate today) {
        if (firstDay == null || today.isBefore(firstDay)) return 0;
        return (int) (ChronoUnit.DAYS.between(firstDay, today) / 7) + 1;
    }

    static boolean matches(int week, int weekday, int courseDay, int fromWeek, int toWeek) {
        return week > 0 && weekday == courseDay && fromWeek > 0 && fromWeek <= week && week <= toWeek;
    }
}
