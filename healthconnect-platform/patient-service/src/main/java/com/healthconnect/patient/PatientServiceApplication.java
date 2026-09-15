package com.healthconnect.patient;

import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

import java.time.LocalDate;

@SpringBootApplication
@EnableJpaRepositories(considerNestedRepositories = true)
public class PatientServiceApplication {

    public static void main(String[] args) {
        SpringApplication.run(PatientServiceApplication.class, args);
    }

    public interface PatientRepository extends JpaRepository<Patient, String> {
    }

    @Bean
    @ConditionalOnProperty(name = "healthconnect.demo-data", havingValue = "true")
    ApplicationRunner seedPatients(PatientRepository patients) {
        return args -> {
            if (patients.count() > 0) return;
            Patient alex = new Patient("pat-alex", "Alex Morgan", "alex.morgan@healthconnect.dev");
            alex.phone = "+1 555 0101";
            alex.dateOfBirth = LocalDate.of(1991, 4, 12);
            Patient priya = new Patient("pat-priya", "Priya Shah", "priya.shah@healthconnect.dev");
            priya.dateOfBirth = LocalDate.of(1986, 9, 3);
            patients.save(alex);
            patients.save(priya);
        };
    }
}
