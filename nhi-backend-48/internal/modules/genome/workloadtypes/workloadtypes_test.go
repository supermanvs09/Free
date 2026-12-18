package workloadtypes

import (
	"testing"
)

func TestConfigureIgnoresEnvFilterAndEnablesAllFamilies(t *testing.T) {
	if err := Configure("ECS,LAMBDA"); err != nil {
		t.Fatalf("Configure returned unexpected error: %v", err)
	}
	list, all := Enabled()
	if !all || len(list) == 0 {
		t.Fatalf("expected all families enabled, got list=%v all=%v", list, all)
	}
	for typ, want := range map[string]bool{
		"ecs_task":                 true,
		"ec2_instance":             true,
		"glue_crawler":             true,
		"lambda_function":          true,
		"step_function":            true,
		"sagemaker_endpoint":       true,
		"codebuild_project":        true,
		"iam_role":                 true,
		"iam_user_service_account": true,
		"app_runner_service":       true,
		"s3_bucket":                false,
		"not_a_type":               false,
	} {
		if _, _, ok := Resolve(typ); ok != want {
			t.Errorf("Resolve(%q): got %v, want %v", typ, ok, want)
		}
	}
	for _, fam := range []string{"ECS", "LAMBDA", "STEP_FUNCTIONS", "STEPFUNCTION", "EC2", "GLUE", "SAGEMAKER", "CODEBUILD", "IAM"} {
		if !Allows(fam) {
			t.Errorf("Allows(%q) = false, want true", fam)
		}
	}
	if Allows("S3") {
		t.Error("Allows(S3) = true, want false")
	}
	if arn, ok := ServerlessARN("LAMBDA", "lambda:111122223333:ap-south-1:billing", ""); !ok || arn != "arn:aws:lambda:ap-south-1:111122223333:function:billing" {
		t.Errorf("ServerlessARN = %q, %v", arn, ok)
	}
}
