package cn.suyan.inbox;

import java.time.Instant;
import java.time.LocalDate;

final class WidgetCalendarTest {
    public static void main(String[] args) {
        LocalDate anchor = LocalDate.parse("2026-09-02"); // Wednesday
        check(WidgetCalendar.week(anchor, LocalDate.parse("2026-09-01")) == 0, "before first week");
        check(WidgetCalendar.week(anchor, anchor) == 1, "first day");
        check(WidgetCalendar.week(anchor, LocalDate.parse("2026-09-08")) == 1, "seventh day");
        check(WidgetCalendar.week(anchor, LocalDate.parse("2026-09-09")) == 2, "eighth day");
        check(WidgetCalendar.week(null, anchor) == 0, "missing semester date");
        check(WidgetCalendar.matches(2, 3, 3, 2, 8), "start week included");
        check(WidgetCalendar.matches(8, 3, 3, 2, 8), "end week included");
        check(!WidgetCalendar.matches(2, 2, 3, 2, 8), "skip different weekday");
        check(!WidgetCalendar.matches(9, 3, 3, 2, 8), "ends after last week");
        check(!WidgetCalendar.matches(0, 3, 3, 0, 8), "no class before first week");
        Instant late = Instant.parse("2026-12-08T15:59:00Z");
        check(WidgetCalendar.today(late).toString().equals("2026-12-08"), "Shanghai local date");
        check(WidgetCalendar.nextRefresh(late).equals(Instant.parse("2026-12-08T16:00:01Z")), "local midnight refresh");
        check(WidgetCalendar.today(Instant.parse("2026-12-08T16:01:00Z")).toString().equals("2026-12-09"), "date rolls forward");
        LocalDate today = LocalDate.parse("2026-12-08");
        check(WidgetCalendar.displayDay(today, today.toEpochDay(), 7).equals(today.plusDays(7)), "a full week ahead is selectable");
        check(WidgetCalendar.displayDay(today, today.toEpochDay(), 90).equals(today.plusDays(7)), "never browse past the supported range");
        check(WidgetCalendar.displayDay(today, today.toEpochDay(), -1).equals(today), "never browse before today");
        check(WidgetCalendar.displayDay(today, today.minusDays(1).toEpochDay(), 5).equals(today), "midnight returns a stale selection to today");
        WidgetSizing small = WidgetSizing.forBounds(176, 152);
        WidgetSizing wider = WidgetSizing.forBounds(310, 152);
        WidgetSizing taller = WidgetSizing.forBounds(176, 340);
        WidgetSizing generous = WidgetSizing.forBounds(310, 340);
        check(wider.courseTitle > small.courseTitle, "horizontal resize affects type");
        check(taller.courseTitle > small.courseTitle, "vertical resize affects type");
        check(generous.date > small.date && generous.padding > small.padding, "large widget expands dates and spacing");
        check(small.detail >= 11 && small.courseTitle > small.detail, "compact widget still has a readable hierarchy");
        WidgetSizing twoColumns = WidgetSizing.forBounds(120, 214);
        WidgetSizing shortLandscape = WidgetSizing.forBounds(272, 108);
        check(twoColumns.compact && shortLandscape.compact, "two columns or a short host use compact controls");
        check(!generous.compact && twoColumns.padding < small.padding, "only the constrained widget uses reduced inset");
        check(twoColumns.detail >= 11 && twoColumns.courseTitle > twoColumns.detail, "two-column text remains readable");
        System.out.println("WidgetCalendarTest PASS (24 checks)");
    }

    private static void check(boolean passed, String label) {
        if (!passed) throw new AssertionError(label);
    }
}
