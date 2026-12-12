package cn.suyan.inbox;

public final class QiluV092Test {
    private static int checks;
    private static void check(boolean ok) {
        if (!ok) throw new AssertionError(checks+1);
        checks++;
    }

    public static void main(String[] args) {
        check(AssistantConnection.readTimeout(-1)==10000);
        check(AssistantConnection.readTimeout(50000)==50000);
        check(AssistantConnection.readTimeout(80000)==80000);
        check(AssistantConnection.readTimeout(Integer.MAX_VALUE)==90000);
        check(AssistantConnection.messageFor(408).equals("联网整理超时"));
        check(AssistantConnection.messageFor(504).equals("联网整理超时"));
        check(AssistantConnection.messageFor(403).contains("权限"));
        check(AssistantConnection.jsonContent("  ```JSON\n{}\n```  ").equals("{}"));
        check(AssistantConnection.jsonContent("```\n{}\n```").equals("{}"));
        check(AssistantConnection.jsonContent("  {}  ").equals("{}"));
        check(AssistantConnection.jsonContent("```json\n{").startsWith("```"));
        System.out.println("QiluV092Test: "+checks+" checks passed");
    }
}
