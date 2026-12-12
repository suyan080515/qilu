package cn.suyan.inbox;

public final class ReminderRulesTest {
    private static void equal(long expected, long actual) {
        if (expected != actual) throw new AssertionError("expected="+expected+", actual="+actual);
    }

    public static void main(String[] args) {
        long event = 4_000_000L;
        equal(2_200_000L, ReminderRules.triggerAt(event, 0L, false, false));
        equal(3_801_000L, ReminderRules.triggerAt(event, 3_800_000L, false, true));
        equal(-1L, ReminderRules.triggerAt(event, 3_800_000L, false, false));
        equal(-1L, ReminderRules.triggerAt(event, 4_000_000L, false, true));
        equal(-1L, ReminderRules.triggerAt(event, 0L, true, true));
        equal(0L, ReminderRules.eventMillis("1970-01-01T08:00"));
        equal(-1L, ReminderRules.eventMillis("2026-02-30T08:00"));
        equal(3_100_000L, ReminderRules.triggerAt(event, 0L, false, false, 15));
        equal(-1L, ReminderRules.triggerAt(event, 3_100_000L, false, false, 15));
        equal(3_101_000L, ReminderRules.triggerAt(event, 3_100_000L, false, true, 15));
        equal(2_200_000L, ReminderRules.triggerAt(event, 0L, false, false, 99));
        equal(event, ReminderRules.triggerAt(event, 0L, false, false, 0));
        long friday=ReminderRules.eventMillis("2026-12-11T21:00");
        equal(ReminderRules.eventMillis("2026-12-14T21:00"),ReminderRules.studyOccurrence(friday,friday+1,"weekdays"));
        equal(ReminderRules.eventMillis("2026-12-12T21:00"),ReminderRules.studyOccurrence(friday,friday+1,"daily"));
        equal(ReminderRules.eventMillis("2026-12-18T21:00"),ReminderRules.studyOccurrence(friday,friday+1,"weekly"));
        equal(friday,ReminderRules.studyOccurrence(friday,friday+1,"once"));
        System.out.println("ReminderRulesTest PASS (16 checks)");
    }
}
